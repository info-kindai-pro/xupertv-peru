import argparse
from hashlib import sha256
from io import BytesIO
import re
import tarfile
import json
from pathlib import Path
import subprocess
import tempfile
import urllib.request

APP_ID = 'com.webosflux.xuptertv.fidelity'
VERSION_PATTERN = re.compile(r'[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}')

UPSTREAM = "cristianco7/XUPER-HYDRA-PORT-WEBOS"
MANIFEST = "actualizacion.json"
UPSTREAM_API = "https://api.github.com/repos/" + UPSTREAM


def upstream_release(tag=None):
    if tag and (not tag.startswith("v") or not VERSION_PATTERN.fullmatch(tag[1:])):
        raise ValueError("Etiqueta upstream inválida")
    route = "latest" if not tag else "tags/" + tag
    request = urllib.request.Request(
        f"{UPSTREAM_API}/releases/{route}",
        headers={"Accept": "application/vnd.github+json", "User-Agent": "XuperTV-Peru"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        release = json.load(response)
    tag = release["tag_name"]
    if release["draft"] or release["prerelease"] or not tag.startswith("v") or not VERSION_PATTERN.fullmatch(tag[1:]):
        raise ValueError("La publicación upstream no es una versión estable reconocida")
    name = f"{APP_ID}_{tag[1:]}_all.ipk"
    asset, = [asset for asset in release["assets"] if asset["name"] == name and asset["state"] == "uploaded"]
    expected_url = f"https://github.com/{UPSTREAM}/releases/download/{tag}/{name}"
    if asset["browser_download_url"] != expected_url:
        raise ValueError("URL de origen inesperada")
    digest = asset.get("digest") or ""
    if not digest.startswith("sha256:") or len(bytes.fromhex(digest[7:])) != 32:
        raise ValueError("GitHub no publicó un SHA-256 válido")
    return tag, expected_url, digest[7:]


def data_inventory(path):
    data = data_tar(path)
    with tarfile.open(fileobj=BytesIO(data), mode="r:gz") as archive:
        members = archive.getmembers()
        if len({item.name for item in members}) != len(members):
            raise ValueError("El paquete contiene archivos duplicados")
        files = {item.name: (
            item.mode, item.uid, item.gid, item.type,
            sha256(archive.extractfile(item).read()).hexdigest() if item.isfile() else item.linkname
        ) for item in members}
        service = f"usr/palm/services/{APP_ID}.service"
        app = f"usr/palm/applications/{APP_ID}"
        contents = {
            "services_json_sha256": f"{service}/services.json",
            "appinfo_sha256": f"{app}/appinfo.json",
            "app_js_sha256": f"{app}/js/app.js",
            "index_html_sha256": f"{app}/index.html",
            "updater_sha256": f"{service}/updater.js",
            "edition_sha256": f"{service}/peru-edition.js",
        }
        return files, contents


def materialize(work, *, repo, tag=None, original=None, smoke_test=False):
    tag, url, expected = upstream_release(tag)
    if original is None:
        original = work / "original.ipk"
        with urllib.request.urlopen(url, timeout=90) as response, original.open("wb") as out:
            digest = sha256()
            length = 0
            while chunk := response.read(262144):
                length += len(chunk)
                if length > 48 * 1024 * 1024:
                    raise ValueError("El paquete supera el tamaño máximo")
                digest.update(chunk)
                out.write(chunk)
        if digest.hexdigest() != expected:
            raise ValueError("El archivo descargado no coincide con el SHA publicado")
    version = tag[1:]
    package = work / f"{APP_ID}_{version}_peru_all.ipk"
    engine = Path(__file__).with_name("edition.cjs")
    command = ["node", str(engine), str(original), str(package), repo, version, expected]
    result = json.loads(subprocess.check_output(command, text=True, encoding="utf-8"))
    before, _ = data_inventory(original)
    after, changed = data_inventory(package)
    if set(before) - set(after) or set(after) - set(before) != {changed["edition_sha256"]}:
        raise ValueError("Cambió la lista de archivos")
    if {name for name in before if before[name] != after[name]} != set(changed.values()) - {changed["edition_sha256"]}:
        raise ValueError("Cambios inesperados fuera del parche")
    for key, name in changed.items():
        if result[key] != after[name][4] or (name in before and before[name][:4] != after[name][:4]):
            raise ValueError(f"Verificación de archivo fallida: {name}")

    # Verificar sintaxis sin ejecutar componentes descargados del upstream.
    with tarfile.open(fileobj=BytesIO(data_tar(package)), mode="r:gz") as archive:
        for label in ("app_js_sha256", "updater_sha256", "edition_sha256"):
            scratch = work / (label + ".js")
            scratch.write_bytes(archive.extractfile(changed[label]).read())
            subprocess.run(["node", "--check", str(scratch)], check=True)
    manifest = {
        "schema": 2,
        "repo": repo,
        "upstream_version": version,
        "upstream_sha256": expected,
        "release_tag": f"{tag}-peru-{result['recipe_sha256'][:12]}",
        **result,
    }
    if smoke_test:
        manifest_file = work / MANIFEST
        manifest_file.write_text(json.dumps(manifest), encoding="utf-8")
        smoke = Path(__file__).parents[1] / "tests" / "ota-local.cjs"
        subprocess.run(["node", str(smoke), str(manifest_file), str(original), str(package),
                        str(work / "edition_sha256.js")], check=True)
    return package, manifest


def data_tar(path):
    raw = path.read_bytes()
    offset = 8
    while offset < len(raw):
        hdr = raw[offset:offset + 60]
        size = int(hdr[48:58])
        if hdr[:16].strip().rstrip(b"/") == b"data.tar.gz":
            return raw[offset + 60:offset + 60 + size]
        offset += 60 + size + size % 2
    raise ValueError("No se encontró data.tar.gz")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--tag")
    parser.add_argument("--repo", default="", help="Repositorio propio en formato dueño/repositorio")
    parser.add_argument("--original", type=Path, help="IPK ya descargado; comprueba su suma oficial")
    parser.add_argument("--smoke-test", action="store_true")
    parser.add_argument("--out", type=Path, default=Path("dist"))
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    if args.smoke_test and not args.repo:
        parser.error("--smoke-test requiere --repo")
    with tempfile.TemporaryDirectory() as tmp:
        package, result = materialize(Path(tmp), repo=args.repo, tag=args.tag,
                                      original=args.original, smoke_test=args.smoke_test)
        destination = args.out / package.name
        destination.write_bytes(package.read_bytes())
    (args.out / MANIFEST).write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result))


if __name__ == "__main__":
    main()
