# De Blender a Ara con un uniforme pintado

[La herramienta](../src/pintar.mts) sustituye la imagen del uniforme en una copia del
[paquete de Aster](../pack/Aster.ara-pack.json). Conserva el patrón, las UV, los pesos, las
mangas, el vuelo de la falda y los botines. Los cambios de geometría en Blender requieren otro proceso.

## Preparar las piezas en Blender

La entrega local trae `pack/Pintura.blend` con los dos atlas sRGB integrados. En una copia del fork se genera con `bash examples/atelier/src/rebuild.sh --from-source`. El archivo [pintura.py](../src/pintura.py) transfiere las UV del OBJ al archivo editable y conserva por separado `Patrones.blend`. Para comprobar la correspondencia, vuelve a abrirlo con el mismo script y la opción `-- --check`.

La falda pertenece al panel 82, las dos mangas al 157 y al 163, y la capa al 34 y al 42. Usa las propiedades **Panel Ara** y **Tipo de UV** para identificar cada objeto. Las zonas de paleta, incluidos los botines, comparten color entre partes distantes. Para un detalle localizado, elige uno de los cinco paneles indicados. Los grupos del bajo y la enagua están definidos en [costuras.json](../src/costuras.json).

## Guardar el color

1. Abre `pack/Pintura.blend`. En **Texture Paint** elige el material
   **Ara · uniforme**, la UV **Atlas Ara** y la imagen **uniforme.png**. Prueba con una
   puntada en la falda del panel 82 y gira el modelo para comprobar su posición.
2. En el editor de imágenes usa **Imagen → Guardar como**. Guarda una copia externa,
   por ejemplo `out/pintura/uniforme.png`. Elige PNG, sRGB, 2048 × 2048, 8 bits por canal
   y RGB o RGBA completamente opaco. Desactiva **Guardar como render** para conservar
   el color base. Mantén la orientación original. Guarda la imagen explícitamente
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

En el [resultado de referencia](pintura.json), solo cambió el PNG del uniforme.
Los otros 547 bloques binarios se conservaron en cada GLB. Atelier mantuvo 354.966 triángulos y
Lirio 304.878. Ambos conservaron 89 articulaciones, 34 expresiones y cinco clips.
