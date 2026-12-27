# Mangas y sisas de Camelia v2

[Ver los dos hombros de Atelier](hombros-atelier.png) · [Ver los dos hombros de Lirio](hombros-lirio.png)

En **P36**, el ajuste de mangas elimina los casos de piel por delante de la tela en los rayos muestreados. En el gesto con ambos brazos en alto, el volumen mínimo de la banda del codo fue del 90,74 % del volumen de enlace en Atelier y del 91,50 % en Lirio. Los resultados se mantienen desde P30. El [cambio de coronilla y nuca](coronilla.json) solo afectó al pelo de Atelier.

Cada fila muestra una clave del GLB de ensayo. Las láminas reúnen Reference al inicio, Idle, Walk, Run y Wave a 0,60 s, y Cheer a 1/6 s. La primera vista es frontal. Los recortes miran cada sisa a 62° y 122° desde el frente y 20° desde abajo. Se usaron las posiciones, los pesos, las expresiones y el color de las texturas del GLB, sin iluminación añadida. Las referencias derecha e izquierda corresponden al personaje.

## Cómo repetir las mediciones

Usa el OBJ, el paquete, las recetas y los dos GLB de la misma [reconstrucción del ejemplo](REPRODUCIR.md#reconstruir-y-medir). La opción `--from-source` de `src/rebuild.sh` genera `pack/origen/uniforme.obj`. Desde la raíz de Ara, con las dependencias de Node, los recursos locales, Python 3 y NumPy, puedes regenerar los informes y ambas láminas. La primera orden muestra el plan sin crear archivos. La segunda usa una carpeta temporal para los GLB del ensayo y actualiza los resultados de `diagnostico/`.

```sh
bash examples/atelier/diagnostico/mediciones.sh --mangas --plan
bash examples/atelier/diagnostico/mediciones.sh --mangas
```

Para conservar los archivos de prueba en `out/` y examinar los movimientos por separado, usa esta variante.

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

El primer argumento de `probar-mangas.mts` es la receta. Sin argumentos elige Atelier. El segundo argumento opcional es la carpeta del kit que contiene `pack/`. Cada ensayo genera un GLB en `out/` con las cinco acciones de la entrega y una sexta, Cheer, que levanta ambas manos. Para medir el GLB de entrega sin exigirle Cheer, usa `python3 -B examples/atelier/diagnostico/axilas.py examples/atelier/modelo/Atelier.glb`.

La opción `--entrega` compara el ensayo con el GLB de cinco acciones. El exportador de Ara añade Cheer al final del archivo. El diagnóstico exige que el ensayo conserve el JSON del original, salvo las entradas añadidas para la nueva animación y el tamaño del bloque binario. Comprueba también todo el contenido binario original, byte a byte. La huella de la entrega figura en `entrega.sha256` y la del ensayo en `sha256`.

La opción `--control` exporta también un archivo terminado en `-control.glb`. Conserva el patrón, la receta, la falda y las acciones. En memoria restaura la máscara automática del cuerpo y retira el canal de pesos de las mangas, con lo que desaparecen las cuatro articulaciones auxiliares y se recupera el ajuste genérico. La comparación mide el efecto conjunto de estos cambios. El paquete original queda intacto.

`hombros.mjs` carga cada animación con Three.js, evalúa el esqueleto y las expresiones y dibuja los triángulos con sus texturas incrustadas. Usa `sharp` para las imágenes. Ambos paquetes ya son dependencias de Ara. Las láminas quedan en `out/hombros-atelier.png` y `out/hombros-lirio.png`. Se puede indicar otro archivo PNG de destino como segundo argumento. La fuente de los rótulos depende del sistema operativo.

## Resultados del ensayo

El ensayo bilateral de P36 usa dos recetas adultas con el mismo paquete. Cada GLB ajustado tiene 89 huesos y 34 expresiones. Se miden **259 claves por archivo** entre Idle (97), Walk (34), Run (23), Wave (49), Reference (31) y Cheer (25). Las 31 claves de Reference repiten la misma pose. Cheer solo se añade a las copias de ensayo.

En cada archivo se lanzaron 209.272 rayos hacia las sisas y 43.512 hacia la zona bajo la capa junto al cuello, **252.784 en total**. La salida de [probar-mangas.mts](probar-mangas.mts) registró 440 vértices adicionales en la máscara de cada cuerpo, 193 del brazo y 27 de la costura por lado.

| Medida | Atelier | Lirio |
|---|---:|---:|
| Distancia entre articulaciones de los hombros | 219,1 mm | 226,3 mm |
| Instante de máxima elevación conjunta en Cheer | 0,166667 s | 0,166667 s |
| Elevación simultánea de las muñecas sobre los hombros en Cheer | 198,3 mm | 192,4 mm |
| Elevación de ambos codos en la misma clave de Cheer | 13,1 mm | 17,1 mm |

La siguiente comparación usa las mismas claves y el mismo patrón. Cada control conserva 85 huesos y las 34 expresiones. Puedes consultar los informes de [Atelier con ajuste](manga-Atelier-completo.json) y [su control](manga-Atelier-control.json), y los de [Lirio con ajuste](manga-Lirio-completo.json) y [su control](manga-Lirio-control.json).

| Medida | Atelier · control | Atelier · ajuste | Lirio · control | Lirio · ajuste |
|---|---:|---:|---:|---:|
| Área del codo derecho en Wave a 0,60 s | 84,85 % | 99,70 % | 84,92 % | 99,68 % |
| Volumen local del codo derecho en esa misma clave | 74,32 % | 93,59 % | 74,58 % | 94,21 % |
| Menor área de codo en ambas mangas y todos los clips | 76,21 % | 99,50 % | 76,12 % | 99,49 % |
| Menor volumen local de codo en ambas mangas y todos los clips | 65,17 % | 90,74 % | 65,01 % | 91,50 % |
| Máximo percentil 95 de longitud relativa de aristas del galón | 2,8267 | 1,0736 | 2,8066 | 1,0986 |
| Rayos con piel visible | 5.606 | 0 | 7.496 | 0 |
| Rayos sin tela | 0 | 0 | 0 | 0 |

Todos los rayos de los controles que encontraron piel por delante de la tela pertenecen a la zona de la axila. Las series de la sisa frontal y del cuello dieron cero también en los controles. En los cuatro archivos el menor volumen de codo aparece en Cheer. Si se consideran solo las cinco acciones de la entrega, el mínimo de las mangas ajustadas se da en Run, con 92,98 % en Atelier y 93,57 % en Lirio.

El [estudio del codo derecho de Atelier](manga.json) mide también el propio GLB de entrega en Idle y Wave. A 0,60 s de Wave, la deformación lineal del GLB (`wave_t060.lbs`) reproduce el 93,59 % de volumen de la tabla. En esa clave, los cuaterniones duales conservan el 97,29 % y la expansión radial alcanza el 111,21 %. Estas dos variantes se calcularon en memoria.

### Capa, corbatín y mangas

En P36, [capa.py](capa.py) comprueba 21 parejas en 205 poses por cuerpo. Son la pose de enlace, una muestra de Reference y las 203 claves de Idle, Walk, Run y Wave, incluido el cierre de Walk a 1,075 s. En [capa.json](capa.json), todos los máximos de `peak_pairs` son cero en ambos cuerpos. Para repetir esta comprobación y la de guantes con Blender, ejecuta `bash examples/atelier/diagnostico/mediciones.sh --capas` desde la raíz.

| Superficies enfrentadas | Parejas |
| --- | ---: |
| Mangas frente a capa, ribete y forro de la capa | 3 |
| Capa frente a su forro y a la levita | 2 |
| Una cola del corbatín con su filete frente a la otra | 1 |
| Cada cola y el conjunto de las alas frente a levita, pechera, capa, ribete y forro | 15 |

El nudo y el engaste del cuello quedan fuera de estas parejas. Las 205 poses de P36 corresponden a los GLB de entrega y excluyen Cheer. El [ensayo anterior a P28](https://github.com/nglmercer/3d-gen/blob/7c53e147095d521a37cd0a52d18b99632fe1b4cc/examples/atelier/diagnostico/MANGAS.md) sí comprobó las cinco primeras parejas en las 25 claves de Cheer sin detectar cruces. Esa observación es histórica.

### Guantes en la pose de referencia

Con Blender se puede repetir el control de los dos GLB de entrega desde la raíz de Ara.

```sh
blender -b --factory-startup -t 1 --python-exit-code 1 --python examples/atelier/diagnostico/guantes.py
```

El programa comprueba que las matrices de la pose Reference sean constantes. Cuenta los cruces entre triángulos de cada guante sin vértices comunes y los cruces con todo `Dress`. Después calcula la menor distancia de cada vértice del guante a las caras de la falda y sus adornos (paneles 82–156). Las aristas pueden acercarse más entre vértices. Los resultados se imprimen en la terminal.

En la [pose Reference](../src/referencia.mts) de P36, la salida de [guantes.py](guantes.py) registra cero cruces internos y cero cruces con el uniforme en los cuatro guantes. El menor margen muestreado fue el de la mano izquierda de Lirio.

| Distancia a la falda | Atelier | Lirio |
|---|---:|---:|
| Mano izquierda | 41,05 mm | 40,33 mm |
| Mano derecha | 40,77 mm | 40,85 mm |

### Identificación de los archivos

En P36 las huellas de los GLB de entrega en [capa.json](capa.json) coinciden con `entrega.sha256` en los informes bilaterales de ambos cuerpos. La de Atelier coincide también con la de [manga.json](manga.json). Las copias con ajuste y Cheer conservan los cinco clips de la entrega y su bloque binario original, 19.102.808 bytes para Atelier y 16.766.024 para Lirio. El campo `sha256` de cada informe bilateral identifica el archivo ensayado.

| Receta | GLB | SHA-256 |
|---|---|---|
| Atelier | Entrega | `1e92c631c9b0f7374c465b904d58c1d2e8c0777fb7b527b5b55921e456a9c553` |
| Atelier | Ensayo con Cheer | `203e996c40f230b6e2f68b37b25b7c702f0332427f18a3453e30abb590fd85f9` |
| Atelier | Control con Cheer | `3762e62cfda3a052d88cf9ee21d5ac447bc37abbf85ab51896e61d19e238671d` |
| Lirio | Entrega | `2966bf128659e67afe900857332b6173e8fc666905db003b6bbaf776681a43ae` |
| Lirio | Ensayo con Cheer | `5effc302cdebfd9bfb024d53aedcb4f8b6d37aa59c9f825fba3d4fc14bf3b089` |
| Lirio | Control con Cheer | `123d7a620ab1ef3ddc222b995bbccc1212cddc727d8bac24229cf26260182640` |

## Cómo se obtiene el ajuste

El importador identifica las piezas con `panelAt`. Sigue las aristas de la seda y sus costuras desde el hombro al puño. Cada manga debe cerrar 107 anillos de 72 puntos y cada costura 107 anillos de cinco. La prueba retira un cuadrilátero interior en cada lado y exige que la reconstrucción rechace ambos patrones abiertos.

El diagnóstico repite el ajuste automático sobre el OBJ. La cobertura adicional sólo puede incluir el brazo superior y los vértices del torso que comparten cara con él. La vista interior de la levita cubre las axilas y sube hasta 24 mm en la espalda. La parte alta de la manga se estrecha bajo la esclavina y el hilo se oscurece al entrar en la vista. Así se suaviza la transición entre el marfil de la seda y el azul de la levita.

La malla del paquete guarda `sleeves`, un byte por punto. Cero conserva los pesos normales. Las demás marcas identifican la esclavina y su bordado, el cuerpo de la levita o la progresión entre copa, brazo, codo y puño. Ara crea dos articulaciones auxiliares por lado. La del codo toma la mitad del giro local del antebrazo. La de la esclavina sigue parte de la elevación del brazo y descarta su torsión. Las pistas del GLB guardan los giros calculados.

## Interpretación del informe

- Las mediciones son relativas a la postura de enlace de cada GLB. `area` mide el anillo 60. `volumen` y `abullonado` usan las bandas 54–66 y 80–98 con tapas temporales. El volumen algebraico mide la forma local de la prenda.
- Los percentiles son cocientes de longitud de las aristas de más de 1 mm en reposo. Un valor de 1 conserva la longitud. [axilas.py](axilas.py) exige con `--validar` un percentil 95 menor de 1,15 en el galón, más del 85 % de volumen y más del 95 % de área de codo en cada lado y acción. En Wave a 0,60 s exige más del 86 % de volumen.
- `elevacion_mm` y `elevacion_codo_mm` miden la altura de la muñeca y del codo respecto al hombro del mismo lado. En Cheer se toma el instante `maximo_s` en el que la menor de las dos elevaciones de muñeca alcanza su máximo. En ese instante se comprueba que ambas muñecas superen los hombros en más de 100 mm y que ambos codos estén por encima de los hombros. La tabla indica el lado más bajo en cada medición.
- En cada clave y lado se lanzan 170 rayos desde la caja torácica hacia la sisa, 234 adicionales hacia su frente y 84 hacia la zona bajo la capa junto al cuello. En el frente se muestrean nueve ángulos entre 41° y 57° desde el lateral y 26 alturas separadas por un 1 % de la semianchura de los hombros.
- Se compara la profundidad máxima de la piel con la de los paneles de la levita, la esclavina y la manga. `sin_tela` cuenta rayos sin intersección textil y `piel_visible` los que encuentran piel por delante o sin cubrir. Los sufijos `_axila`, `_sisa_frontal` y `_cuello` separan las tres series. Si hay incidencias, `incidencias_s` indica en qué instantes revisar la animación.

Las pruebas muestrean direcciones y alturas concretas en cada clave. No descartan aberturas entre muestras ni todas las intersecciones entre capas. Las pistas auxiliares funcionan al reproducir el GLB exportado. Para aplicar movimientos externos directamente al rig hay que volver a calcular esos giros o animarlos. Esta corrección no simula la colisión del tejido en tiempo real.
