# Pintura localizada en el vestido de Camelia v2

[Cuatro vistas en Three.js](marcas-three.png) · [Cuatro vistas en Blender](marcas-blender.png) · [Medidas y controles](marcas.json)

![Comparación frontal y a 40 grados del vestido original y su copia con dos manchas](marcas-detalle.png)

El turquesa queda en un pliegue bajo la hebilla. El frambuesa aparece bajo la capa, en la manga izquierda del personaje. La primera fila muestra el frente y la segunda, el giro de 40°. En las imágenes completas se ven también el perfil y la espalda.

## Repetir la prueba

Con las dependencias de la raíz y de `examples/atelier/visor` instaladas según el [ejemplo](../README.md), ejecuta desde la raíz de Ara el siguiente comando. Requiere Blender y Chromium de Playwright con WebGL 2. Se probó con Node.js 26 y Blender 5.

```sh
node examples/atelier/diagnostico/marcas.mjs examples/atelier/modelo/Atelier.glb
```

La ruta del GLB es opcional y debe corresponder al patrón y la pose de Atelier v2. Las variables `CHROME` y `BLENDER` permiten indicar ejecutables locales y `HILOS` fija los hilos de Blender, dos por defecto. El proceso regenera los tres PNG y el JSON de esta página. Borra la copia marcada y los controles temporales al salir.

## Qué se mide

- En el atlas de 2048 × 2048 se cambian únicamente dos zonas del PNG de `Dress`. Se comprueba byte a byte que el GLB original sigue intacto y que el resto de los bloques binarios coincide en la copia. Esto incluye malla, pesos, expresiones y clips. El JSON registra los dos SHA-256.
- Las coordenadas parten de la esquina superior izquierda. Cada marca se muestrea en el centro y hacia ambos lados de U y V. Los vectores `deltaUMm` y `deltaVMm` miden el desplazamiento sobre la superficie en milímetros. Se examinan todos los triángulos cuyas cotas UV alcanzan el pincel o su margen de un téxel. Tienen que pertenecer al panel previsto, estar a menos de 65 mm del centro y, en la falda, quedar dentro del pliegue 22.
- Ambos motores leen el GLB sin ajustes de Ara y evalúan `Reference@0` a 0°, 40°, 90° y 180°. Se proyectan los vértices afectados por la pintura con los pesos y la pose del personaje. Se compara la imagen completa con y sin pintura. `outside` cuenta píxeles con diferencias mayores que 12 niveles sRGB fuera de las zonas previstas, ampliadas tres píxeles para el filtrado. `maxOutsideDelta` incluye también las variaciones menores.
- Las diferencias son el máximo absoluto entre canales de 8 bits. Se comparan los centros visibles de las marcas y sus colores originales con el PNG. Para el resto del vestido se usa una máscara de material obtenida en Three.js, con dos píxeles retirados del borde. `baseColorDelta` incluye costuras, ribetes y solapes donde el muestreo puede diferir entre motores. `flatDelta` separa los tonos uniformes cuyos cuatro vecinos varían como máximo seis niveles en ambos motores.
- En cada motor se vuelve a renderizar la copia con las luces a cero. El vestido sin iluminación debe conservar su color con una diferencia máxima de dos niveles. Se revisan también los brillos con los tres canales en 200 o más y se exige una respuesta a la luz fuera del vestido. Los guantes usan iluminación física y muestran ruido en Cycles con ocho muestras y sin reducción de ruido.

Las mediciones corresponden a esta pose, dos trazos y la resolución indicada. La inspección geométrica incluye las caras ocultas. La comparación entre imágenes depende del filtrado de cada reproductor.
