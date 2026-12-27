# De Blender a Ara con un uniforme pintado

[La herramienta](../src/pintar.mts) sustituye la imagen del uniforme en una copia del
[paquete de Aster](../pack/Aster.ara-pack.json). Conserva el patrón, las UV, los pesos, las
mangas, el vuelo de la falda y los botines. Los cambios de geometría en Blender requieren otro proceso.

## Preparar las piezas en Blender

La entrega local trae `pack/Pintura.blend` con los dos atlas sRGB integrados. En una copia del fork se genera con `bash examples/atelier/src/rebuild.sh --from-source`. El archivo [pintura.py](../src/pintura.py) transfiere las UV del OBJ al archivo editable y conserva por separado `Patrones.blend`. Para comprobar la correspondencia, vuelve a abrirlo con el mismo script y la opción `-- --check`.

Busca **Panel Ara** y **Tipo de UV** en las propiedades del objeto. Estos son los cinco paneles con UV espaciales del [atlas](../src/atlas.py). Las coordenadas en el PNG empiezan en cero, en la esquina superior izquierda. Los rangos incluyen los márgenes de cada bloque para el filtrado.

| Pieza del personaje | Panel | X en píxeles | Y en píxeles |
| --- | ---: | ---: | ---: |
| Esclavina derecha | 34 | 256–383 | 256–383 |
| Esclavina izquierda | 42 | 1.280–1.407 | 256–383 |
| Falda de 22 tablas | 82 | 0–1.023 | 1.536–2.047 |
| Manga derecha | 157 | 1.664–1.791 | 1.152–1.279 |
| Manga izquierda | 163 | 384–511 | 1.280–1.407 |

La falda ocupa el bloque inferior izquierdo de 1.024 × 512, que [Ara identifica como 82](../src/panel.mjs). Los extremos horizontales del desarrollo se unen en la primera tabla. Revisa la continuidad del trazo al girar la prenda. En modo Edición, los grupos **Oro superior**, **Oro inferior** y **Vuelta del bajo** seleccionan filas del mismo paño. **Fijación de la enagua** selecciona la primera fila del panel 105. Son [selecciones del patrón](../src/costuras.json), independientes de los pesos del esqueleto.

El resto del uniforme, incluidos el cinturón y el forro, y todo el atlas de botines de 512 × 512 usan UV de paleta. Una pincelada puede modificar piezas alejadas que comparten color. La herramienta de reimportación acepta únicamente el atlas del uniforme.

## Conservar las sombras y los brillos

En Blender, el material **Ara · uniforme** conecta el color a emisión. En el GLB, **Dress** usa `KHR_materials_unlit` y un factor de color blanco. La sombra de la cinturilla, el brillo de las tablas y la sombra de los pliegues sobre los dos galones ya están pintados. Comprueba el resultado con la transformación de color habitual del visor. Si una segunda luz cambia los brillos del vestido, revisa si el reproductor respeta esa extensión. **Gloves** y **Briefs** sí usan iluminación.

## Guardar el color

1. Abre `pack/Pintura.blend`. En **Texture Paint** elige el material
   **Ara · uniforme**, la UV **Atlas Ara** y la imagen **uniforme.png**. Prueba con una
   puntada en la falda del panel 82 y gira el modelo para comprobar su posición.
2. En el editor de imágenes usa **Imagen → Guardar como**. Guarda una copia externa,
   por ejemplo `out/pintura/uniforme.png`. Elige PNG, sRGB, 2048 × 2048, 8 bits por canal
   y RGB o RGBA completamente opaco. Desactiva **Guardar como render** para conservar
   el color base. Mantén la orientación original y evita PNG indexado o animado. Guarda la imagen explícitamente
   para evitar perder pinceladas al cerrar Blender.
3. Reserva una carpeta distinta para cada variante. Evita guardar sobre
   `pack/origen/uniforme.png` porque `ara.mts --construir` regenera esa imagen.

## Crear y probar una copia

Instala las [dependencias](../README.md#run-it) y ejecuta el comando desde la raíz del repositorio.

```sh
node --import tsx examples/atelier/src/pintar.mts out/pintura/uniforme.png out/menta/Menta.ara-pack.json --glb
```

Con `--glb` se necesitan también los recursos de Ara. Se generan **Atelier.glb** y
**Lirio.glb** con Idle, Walk, Run, Wave y Reference para revisar el color en un visor glTF
compatible con `KHR_materials_unlit`. Omite `--glb` si solo necesitas el pack y las dos recetas.

En Ara abre **Detailed → Clothing → Add clothing pack… → Choose files…** y carga
`out/menta/Menta.ara-pack.json`. Luego usa **Open character** con
`out/menta/Atelier.params.json` o `out/menta/Lirio.params.json`. Ambas recetas apuntan al
nuevo uniforme y a los botines de la copia. El nombre **Aster · Pintura** y su sufijo
identifican la variante. El mismo pack de partida y los mismos píxeles producen el mismo ID.
Puedes conservar el pack original instalado.

Si ya existe cualquiera de las salidas, elige otra carpeta. El límite es de 12.000.000
bytes para el PNG de entrada y para la textura normalizada, y de 32.000.000 bytes para
el pack resultante. Se elimina la información auxiliar al codificar el color en RGB.

## Verificación sin modificar los originales

```sh
node --import tsx examples/atelier/diagnostico/pintura.mjs
```

[La prueba](pintura.mjs) extrae el PNG del pack, comprueba los 4.194.304 píxeles y
pinta un rombo turquesa de 221 píxeles en la [zona de prueba de la falda](marcas.md).
Exporta ambos personajes, originales y editados, en una carpeta temporal. El resumen JSON
confirma el color de la textura enlazada a **Dress** y la igualdad de todos los demás
bloques binarios, incluidos peinado, UV, pesos, expresiones y animaciones. La prueba también
rechaza archivos dañados, dimensiones y profundidad incorrectas, transparencias, exceso
de tamaño y colisiones con recetas existentes. Al terminar elimina sus copias temporales.

El rombo ocupa los píxeles que cumplen `|x − 911| + |y − 1624| ≤ 10` y se pinta con RGB (0, 221, 168). Comprueba en [pintura.json](pintura.json) que el valor `rgb` de cada modelo coincida con `editedRgb` y que `unchangedViews` sea 547. Los GLB de P28 tienen 355.030 triángulos en Atelier y 304.942 en Lirio, 89 articulaciones, 34 expresiones y cinco clips por cuerpo.

La [prueba de dos marcas](marcas.md) evalúa otro aspecto. Cambia dos zonas del GLB de Atelier, una en la tabla 22 y otra en la manga izquierda, y comprueba su proyección en cuatro ángulos. [marcas.json](marcas.json) registra en `outside` los píxeles que difieren en más de 12 niveles en algún canal fuera de las zonas previstas, con tres píxeles de margen. Con Blender y Chromium de Playwright instalados, esta orden regenera ambos informes y las imágenes de comparación desde la raíz del repositorio.

```sh
bash examples/atelier/diagnostico/mediciones.sh --pintura
```
