# Mangas y sisas de Camelia v2

[Ver los dos hombros de Atelier](hombros-atelier.png) · [Ver los dos hombros de Lirio](hombros-lirio.png)

Cada fila muestra una clave del GLB de ensayo. La primera vista es frontal. Los recortes miran cada sisa a 62° y 122° desde el frente y 20° desde abajo. Se usaron las posiciones, los pesos, las expresiones y el color de las texturas del GLB, sin iluminación añadida. Las referencias derecha e izquierda corresponden al personaje.

## Cómo repetir las mediciones

Usa el OBJ, el paquete y las recetas de la misma reconstrucción del ejemplo. Desde la raíz de Ara, con sus dependencias de Node, los recursos locales del proyecto, Python 3 y NumPy, ejecuta lo siguiente.

```sh
node --import tsx scripts/sleeves-check.ts
for cuerpo in Atelier Lirio
do
  node --import tsx examples/atelier/diagnostico/probar-mangas.mts "examples/atelier/modelo/$cuerpo.params.json" --control &&
  OPENBLAS_NUM_THREADS=1 python3 -B examples/atelier/diagnostico/axilas.py "out/mangas-$cuerpo.glb" --validar --entrega "examples/atelier/modelo/$cuerpo.glb" > "out/mangas-$cuerpo.json" &&
  OPENBLAS_NUM_THREADS=1 python3 -B examples/atelier/diagnostico/axilas.py "out/mangas-$cuerpo-control.glb" > "out/mangas-$cuerpo-control.json" &&
  node examples/atelier/diagnostico/hombros.mjs "out/mangas-$cuerpo.glb" || exit 1
done
```

El primer argumento de `probar-mangas.mts` es la receta. Sin argumentos elige Atelier. El segundo argumento opcional es la carpeta del kit que contiene `pack/`. Cada ensayo genera un GLB en `out/` con las cinco acciones de la entrega y una sexta, Cheer, que levanta ambas manos. Para medir el GLB de entrega sin exigirle Cheer, usa `python3 -B examples/atelier/diagnostico/axilas.py`.

La opción `--entrega` compara el ensayo con el GLB de cinco acciones. El exportador de Ara añade Cheer al final del archivo. El diagnóstico exige que el ensayo conserve el JSON del original, salvo las entradas añadidas para la nueva animación y el tamaño del bloque binario. Comprueba también todo el contenido binario original, byte a byte. La huella de la entrega figura en `entrega.sha256` y la del ensayo en `sha256`.

La opción `--control` exporta también un archivo terminado en `-control.glb`. Conserva el patrón, la receta, la falda y las acciones. En memoria restaura la máscara automática del cuerpo y retira el canal de pesos de las mangas, con lo que desaparecen las cuatro articulaciones auxiliares y se recupera el ajuste genérico. La comparación mide el efecto conjunto de estos cambios. El paquete original queda intacto.

`hombros.mjs` carga cada animación con Three.js, evalúa el esqueleto y las expresiones y dibuja los triángulos con sus texturas incrustadas. Usa `sharp` para las imágenes. Ambos paquetes ya son dependencias de Ara. Las láminas quedan en `out/hombros-atelier.png` y `out/hombros-lirio.png`. Se puede indicar otro archivo PNG de destino como segundo argumento. La fuente de los rótulos depende del sistema operativo.

## Resultados del ensayo

Se probaron dos recetas adultas sobre el mismo paquete, con 89 huesos, 34 expresiones y 259 claves por modelo. En cada uno se lanzaron 209.272 rayos hacia las sisas y 43.512 hacia la parte posterior del cuello. Todos encontraron tela y ninguno detectó piel por delante. La máscara añadió 196 vértices de brazo y 27 de costura por lado a la cobertura automática de Ara.

| Medida | Atelier | Lirio |
|---|---:|---:|
| Distancia entre articulaciones de los hombros | 219,1 mm | 226,3 mm |
| Elevación simultánea de las muñecas sobre los hombros en Cheer | 198,3 mm | 192,4 mm |
| Elevación de ambos codos en la misma clave de Cheer | 13,1 mm | 17,1 mm |

La siguiente comparación usa las mismas claves y el mismo patrón. Cada control conserva 85 huesos y las 34 expresiones.

| Medida | Atelier · control | Atelier · ajuste | Lirio · control | Lirio · ajuste |
|---|---:|---:|---:|---:|
| Área del codo derecho en Wave a 0,60 s | 84,85 % | 99,70 % | 84,92 % | 99,68 % |
| Volumen local del codo derecho en esa misma clave | 74,32 % | 93,59 % | 74,58 % | 94,21 % |
| Menor volumen local de codo en ambas mangas y todos los clips | 65,17 % | 90,74 % | 65,01 % | 91,50 % |
| Máximo percentil 95 de longitud relativa de aristas del galón | 2,2456 | 1,0243 | 2,1353 | 1,0207 |
| Rayos con piel visible | 3.721 | 0 | 5.616 | 0 |
| Rayos sin tela | 0 | 0 | 0 | 0 |

### Archivos verificados

| Receta | GLB | SHA-256 |
|---|---|---|
| Atelier | Entrega | `85821fd76607f0c3746e5d0face41d0dc8c3070bcbc2d751e8b4043252bd9795` |
| Atelier | Ensayo con Cheer | `4939d4d9c1c721f73833f40413255f8e6ddeaed46d2c53d2ff1390853522c470` |
| Atelier | Control | `dc8bb87d4b7c80f2ee10174495dc53076d3bffdfa4b3f07388debef777e4fd33` |
| Lirio | Entrega | `8a2d7d26483d93b2a6937b38e19106807921101aec33e212f758a25c86287014` |
| Lirio | Ensayo con Cheer | `895bd5a3fe96927194de9058e6929285b4355c263521d3606bf09fd1f2a21212` |
| Lirio | Control | `5d3e64176947b5a89ef75ef17a7ab4257cad3f60af2cb4d136b1711080f8d4bf` |

## Cómo se obtiene el ajuste

El importador identifica las piezas con `panelAt`. Sigue las aristas de la seda y sus costuras desde el hombro al puño. Cada manga debe cerrar 107 anillos de 72 puntos y cada costura 107 anillos de cinco. La prueba retira un cuadrilátero interior en cada lado y exige que la reconstrucción rechace ambos patrones abiertos.

El diagnóstico repite el ajuste automático sobre el OBJ. La cobertura adicional sólo puede incluir el brazo superior y los vértices del torso que comparten cara con él. La vista interior de la levita cubre las axilas y sube hasta 24 mm en la espalda. La parte alta de la manga se estrecha bajo la esclavina y el hilo se oscurece al entrar en la vista. Así se suaviza la transición entre el marfil de la seda y el azul de la levita.

La malla del paquete guarda `sleeves`, un byte por punto. Cero conserva los pesos normales. Las demás marcas identifican la esclavina y su bordado, el cuerpo de la levita o la progresión entre copa, brazo, codo y puño. Ara crea dos articulaciones auxiliares por lado. La del codo toma la mitad del giro local del antebrazo. La de la esclavina sigue parte de la elevación del brazo y descarta su torsión. Las pistas del GLB guardan los giros calculados.

## Interpretación del informe

- Las mediciones son relativas a la postura de enlace de cada GLB. `area` mide el anillo 60. `volumen` y `abullonado` usan las bandas 54–66 y 80–98 con tapas temporales. El volumen algebraico mide la forma local de la prenda.
- Los percentiles son cocientes de longitud de las aristas de más de 1 mm en reposo. Un valor de 1 conserva la longitud.
- `elevacion_mm` y `elevacion_codo_mm` miden la altura de la muñeca y del codo respecto al hombro del mismo lado. En Cheer se toma el instante `maximo_s` en el que la menor de las dos elevaciones de muñeca alcanza su máximo. En ese instante se comprueba que ambas muñecas superen los hombros en más de 100 mm y que ambos codos estén por encima de los hombros. La tabla indica el lado más bajo en cada medición.
- En cada clave y lado se lanzan 170 rayos desde la caja torácica hacia la sisa, 234 adicionales hacia su frente y 84 hacia la zona bajo la capa junto al cuello. En el frente se muestrean nueve ángulos entre 41° y 57° desde el lateral y 26 alturas separadas por un 1 % de la semianchura de los hombros.
- Se compara la profundidad máxima de la piel con la de los paneles de la levita, la esclavina y la manga. `sin_tela` cuenta rayos sin intersección textil y `piel_visible` los que encuentran piel por delante o sin cubrir. Los sufijos `_axila`, `_sisa_frontal` y `_cuello` separan las tres series. Si hay incidencias, `incidencias_s` indica en qué instantes revisar la animación.

Las pruebas muestrean direcciones y alturas concretas en cada clave. No descartan aberturas entre muestras ni todas las intersecciones entre capas. Las pistas auxiliares funcionan al reproducir el GLB exportado. Para aplicar movimientos externos directamente al rig hay que volver a calcular esos giros o animarlos. Esta corrección no simula la colisión del tejido en tiempo real.
