# XuperTV LG OS

Personalización local del port de CristiancoDEV. La app muestra **XuperTV LG OS** y guarda el último canal seleccionado que tenga una estrella. Si no hay uno guardado disponible, abre **HBO Family** cuando está en el catálogo.

La esquina superior muestra **By KindAI.pro**. Al abrir la app, el canal en vivo pasa a pantalla completa tras 15 segundos de reproducción sin usar el mando. Al pulsar Atrás puedes quedarte en el menú. El crédito original del port sigue en «Acerca de».

Si dejaste una película o un episodio a medias, al abrir aparece **¿Continuar viendo?** con el título y el minuto. Pulsa OK para reanudar, o Atrás para descartar. Si dejas el mando quieto, el canal en vivo pasa a pantalla completa como siempre.

### Historial, búsqueda y vista familiar

En **Historial**, OK sobre una película o episodio pendiente reanuda desde el minuto guardado. En **Buscar**, selecciona el campo de texto, pulsa OK y usa el micrófono del teclado de LG o el dictado compatible de tu Magic Remote.

La ficha muestra la clasificación disponible, el país y, en **En familia**, la fuente y los avisos. El [registro público IKLU](https://kavi.fi/wp-content/uploads/2020/03/aPI.pdf) proporciona edades y avisos de Finlandia. [Wikidata](https://www.wikidata.org/) aporta nombres traducidos, identificadores de IMDb y clasificaciones alternativas con su jurisdicción. La guía de padres de IMDb se abre cuando se identifica el título. Las clasificaciones de episodios se consultan por temporada y número.

En **Filtrar catálogo → En familia** puedes elegir una edad máxima, mostrar fichas con clasificación, buscar fichas sin los cuatro avisos registrados o ver las que aprobaste en casa. «Consultar más títulos» revisa hasta ocho fichas del catálogo por tanda. Las fichas abiertas también se guardan en la caché del televisor. Los resultados se ordenan según los géneros de tus «Me gusta», favoritos e historial. Tus preferencias se guardan en el LG. Una ficha sin avisos registrados describe el registro consultado; la ausencia de escenas no está garantizada.

**GitHub Actions → receta de publicación → LG → IPK original verificado → IPK Perú → instalador de webOS**

Actions revisa publicaciones estables a diario y también puede ejecutarse manualmente. Descarga el original, valida su SHA-256, produce el IPK personalizado en el runner y simula la actualización con ese archivo. Publica solo `actualizacion.json` en Releases. El LG lee ese manifiesto por HTTPS, prepara la versión con el motor que se instaló inicialmente, verifica los archivos modificados y ofrece instalarla en la app. El IPK original, el generado, las claves y las credenciales quedan fuera de Git.

## Primera instalación

1. Vincula este repositorio al dueño de GitHub que prefieras. Usa un repositorio público para que el LG pueda leer el manifiesto sin una cuenta ni un token. Anota el identificador exacto `dueño/repositorio`. Si usas un nombre alternativo, configura localmente el correo `noreply` que GitHub te asignó.
2. Publica la rama `main` y comprueba el primer run de **Compilar XuperTV LG OS**. Su Release debe tener el manifiesto `actualizacion.json`.
3. En este PC con Python 3.10+ y Node.js 22, genera el instalador inicial con el mismo identificador.

   ```powershell
   python scripts/build_release.py --repo DUENO/REPOSITORIO --smoke-test
   ```

   Puedes indicar `--original RUTA` si ya tienes el IPK oficial. El script vuelve a consultar la publicación del tag y valida la suma publicada. El IPK queda en `dist/`.

4. Instala ese IPK con Developer Mode desde el PC por la red local. Conserva el original como respaldo. Una vez instalado, abre la app y comprueba el título, el canal favorito y la consulta de actualizaciones. Para probar una instalación OTA real, hace falta una publicación posterior compatible.

   ```powershell
   ares-install --device NOMBRE_DEL_LG .\dist\ARCHIVO_PERU.ipk
   ares-launch --device NOMBRE_DEL_LG com.webosflux.xuptertv.fidelity
   ```

El televisor necesita acceso a GitHub y su sesión normal de Developer Mode. Las conexiones validan TLS. El firmware puede limitar TLS, memoria y permisos de instalación, por lo que la primera OTA real se verifica en el LG. Si el upstream cambia los puntos que parcheamos, el workflow falla antes de publicar y el LG conserva la versión instalada. Si se cambia el motor del parche, hay que reinstalarlo una vez desde el PC. Un repo privado necesita otro medio para entregar el manifiesto al LG.

- [Código original](https://github.com/cristianco7/XUPER-HYDRA-PORT-WEBOS) y [licencia upstream](https://github.com/cristianco7/XUPER-HYDRA-PORT-WEBOS/blob/main/LICENSE)
- [Developer Mode de LG](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app)
- [Correo privado en los commits](https://docs.github.com/en/account-and-profile/how-tos/email-preferences/setting-your-commit-email-address)
