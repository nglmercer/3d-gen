# Aster · Qué limita el parecido con el diseño

**Primero ajustaría el conjunto formado por el cuerpo, el cinturón y la capa.** La diferencia de silueta ya existe con la ropa quieta. Hay otros dos problemas independientes al animar. Los huesos comprimen parte de la manga al saludar y el visor corrige la posición de la falda en cada pose sin conservar la inercia de la tela.

[Comparación interactiva](Comparar.html) · [Cortes horizontales](Cortes.html) · [Dibujo](../referencias/Aster.png) · [Cuatro vistas del GLB](../modelo/cuatro-vistas.png) · [Backlog del fork](https://github.com/nglmercer/3d-gen/issues)

Para ver las guías, abre `diagnostico/Comparar.html` desde una copia local del ejemplo o del kit. Funciona sin servidor. Prueba **Vuelo relativo**, luego **Superponer** y **Nivel del bajo**. Las cifras de este informe corresponden al uniforme Camelia de la [receta Atelier](../modelo/Atelier.params.json). El GLB de catálogo de Aster lleva otra ropa.

## 1. El cinturón cambia cómo se lee toda la falda

Normalicé por la altura visible de cada vista, desde la coronilla hasta la suela más baja. La cámara de Blender es ortográfica. El modelo está en `Idle`, fotograma 10 a 30 Hz, con los brazos bajados. En la ilustración los brazos están algo separados, los dedos más abiertos y los pies en otra postura. La proyección permite comparar proporciones visuales. No permite deducir un volumen 3D único ni la distancia al cuerpo.

| Medida frontal | Dibujo, 997 px de alto | Modelo, 1092 px de alto | Interpretación |
| --- | ---: | ---: | --- |
| Pelo y adorno, ancho máximo | 14,84 % | 15,48 % | Diferencia frontal pequeña comparada con la ropa |
| Capa, ancho exterior | 22,37 % | 32,60 % | Un 46 % más ancha |
| Cinturón, ancho central | 9,53 % | 17,12 % | Un 80 % más ancho |
| Bajo, ancho exterior | 24,97 % | 31,59 % | Un 27 % más ancho |
| Ancho del bajo dividido por el del cinturón | 2,62× | 1,84× | La falda se abre menos en relación con su cintura |
| Coronilla al centro del cinturón | 31,09 % | 36,54 % | La cintura cae 5,45 puntos |
| Coronilla al final visible de la falda en el centro | 51,96 % | 59,71 % | El bajo cae 7,75 puntos |
| Bajo a suela | 48,04 % | 40,29 % | Menor longitud de pierna visible |

En una figura de 1000 px, la diferencia de nivel del bajo equivale a unos 78 px. De ellos, 54–55 px proceden del nivel de la cintura y 23 px del tramo que va del cinturón al borde. **Cerca del 70 % del desfase ya está presente en el cinturón.** Es una descomposición geométrica. Sería prematuro alargar los huesos de la pierna o recortar la falda 78 px.

La espalda reproduce el efecto. El ancho del cinturón pasa del 9,15 % al 17,12 % y el vuelo relativo de 2,67× a 1,84×. En perfil, la extensión aparente del bajo pasa del 19,94 % al 23,53 %. En tres cuartos, el ángulo dibujado puede diferir de los 40° de la cámara. En ambas vistas oblicuas descarté el ancho del cinturón porque se superpone con los brazos.

**Método.** [medir.mjs](medir.mjs) lee las dos imágenes sin modificarlas. El eje, las bandas de búsqueda y la altura media del cinturón se eligen a mano. El contraste frente al fondo delimita los segmentos. El bajo central se aproxima por el primer hueco de al menos cuatro píxeles entre las piernas que persiste tres filas. El ancho usa la fila más ancha del bajo, a otra altura. Los datos frontales brutos son 223, 95 y 249 px para capa, cinturón y bajo en la lámina y 356, 187 y 345 px en el render. Al cambiar el umbral de color de 14 a 32, la lectura frontal del cinturón del modelo varía menos de 0,1 puntos. Esta prueba de sensibilidad no incluye el error de pose, la selección manual ni la interpretación del dibujo. [Coordenadas, archivos y tres umbrales](medidas.json) · [Cámaras](../src/renderizar.sh)

[![Comparación frontal con guías sobre el cinturón y el bajo](silueta.png)](Comparar.html)

## 2. Qué etapa cambia la silueta

Medí las mismas piezas por su identificador de patrón y su celda UV. El OBJ ya fue ajustado al cuerpo femenino en Blender. El GLB base corresponde a la pose A del esqueleto, con zapatos de tacón de 55 mm. La tercera columna aplica las matrices y los pesos de la pose de la lámina 3D. Son extensiones laterales de vértices en milímetros e incluyen geometría oculta.

| Pieza | OBJ de Camelia | GLB base | GLB en Idle 10 |
| --- | ---: | ---: | ---: |
| Capa, borde y forro | 641,44 | 641,64 | 548,90 |
| Borde superior del cuello | 165,21 | 165,93 | 179,48 |
| Cinturón | 283,62 | 288,25 | 288,49 |
| Falda exterior | 545,50 | 545,96 | 530,48 |
| Falda / cinturón | 1,92× | 1,89× | 1,84× |

La importación cambia el ancho de la falda en menos de medio milímetro. El origen de la diferencia de vuelo está en el [ajuste del patrón](../src/vestido_ara.py). La tabla `_CORTES` convierte un píxel lateral en 2,97 mm junto al cinturón, frente a 2,22 mm cerca del bajo. El factor mayor en la cintura ayuda a vestir el torso de MakeHuman, pero reduce el contraste entre cintura y falda. [Auditoría por pieza](patron.json) · [Cálculo de matrices y cortes](patron.py)

**Capa y cuello.** La capa se estrecha un 14,5 % al bajar los brazos. En el paño lateral de las piezas 34 y 42, a más de 215 mm del eje, los húmeros suman un 94,52 % de influencia media. La parte exterior sigue al brazo casi como otra manga. A 1420 mm del suelo en la pose base, la piel del cuello mide 85,82 mm y la gola 173,62 mm de ancho. Es una comparación de envolventes, no un espesor. [Ara ajusta las prendas al cuerpo](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/core/human.ts#L372-L396) antes del [estrechamiento local del cuello anime](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/core/looks/anime/index.ts#L49-L92), que llega al 18 %. Conviene encajar la gola sobre esa superficie final y hacer que el borde, el paño y el forro compartan la misma deformación cerca de la clavícula.

### Cuánto permiten los controles existentes

Usé `buildHuman` con la receta y el paquete reales, en memoria. Corté la superficie completa del torso a la altura media del cinturón antes de ocultar la piel. Alineé las coordenadas con cuatro articulaciones. Cada fila individual conserva todos los demás valores de Atelier. Las anchuras son máximos laterales. El nivel del cinturón es la distancia desde el extremo superior de la malla dividida por su altura completa, en pose A.

| Variante de diagnóstico | Torso (mm) | Cinturón (mm) | Cinturón / altura | Nivel | Falda / cinturón |
| --- | ---: | ---: | ---: | ---: | ---: |
| Atelier | 234,4 | 288,2 | 17,18 % | 36,75 % | 1,89× |
| `torso/torso-scale-horiz = -1` | 182,3 | 230,8 | 13,76 % | 36,75 % | 2,37× |
| `hip/hip-waist = 1` | 234,8 | 288,2 | 17,18 % | 35,17 % | 1,89× |
| `proportions = 1` | 227,8 | 278,0 | 16,52 % | 36,58 % | 1,95× |
| `weight = 0.25` | 221,7 | 277,7 | 16,54 % | 36,82 % | 1,92× |
| Los cuatro cambios juntos | 162,8 | 213,0 | 12,64 % | 35,14 % | 2,50× |

Al escalar el dibujo a los 1678 mm de la malla original, su cinturón equivaldría a unos 160 mm de ancho proyectado. Esa cifra queda por debajo de los 234 mm del torso original. Con los cuatro cambios, el torso se acerca a esa medida, pero aún necesita espacio para la prenda. El cinturón sigue midiendo 213 mm. La falda todavía alcanza 531 mm. La holgura debe evaluarse con cortes, porque la resta de anchos máximos no mide la distancia mínima entre superficies.

**Decisión.** Los controles actuales permiten explorar un cuerpo estilizado y acotar el siguiente molde. Ajustaría los niveles de cintura y bajo, el volumen de hombros y las holguras del patrón para ese cuerpo. No adoptaría los valores extremos de la tabla como receta final. Las seis muestras delimitan el efecto de esos cambios concretos. No agotan las combinaciones posibles ni validan anatomía, colisiones o aspecto en movimiento. [Datos](controles.json) · [Ensayo de parámetros](controles.mts)

## 3. Por qué se cruzan las capas

Hice cortes horizontales estrictos entre falda y enagua, piezas 82 y 105, antes de cargar el uniforme en Ara. Repetí la triangulación de las caras de cuatro lados por ambas diagonales. Las dos dieron la misma primera fila. Para el GLB desplacé los planos por el cambio de altura del centro del cinturón.

| Etapa | Corte 1 | Corte 2 | Corte 3 | Corte 4 | Corte 5 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Altura inicial del corte, en mm | 632,4 | 644,4 | 659,4 | 681,4 | 695,4 |
| Cruces de segmentos en OBJ | 6 | 28 | 46 | 44 | 50 |
| Cruces en GLB base | 8 | 32 | 56 | 50 | 52 |
| Cruces en Idle 10 | 8 | 34 | 66 | 50 | 52 |

**Hay cruces en los cinco planos antes de activar el esqueleto.** El [generador de pliegues y forro](../src/vestuario.py) hace entrar el pliegue hasta 6,2 unidades del patrón y su retorno hasta otras 4,5. El forro ondula independientemente alrededor de un desplazamiento interior de 9,3. Las dos superficies pueden intercambiar su orden. El ajuste de la pierna puede agravar el contacto.

En las [23 muestras de Run](../comprobaciones/capas.json), con la corrección revisada, aún se registran entre 1594 y 1614 pares de triángulos en contacto o intersección por pose entre tela y enagua, incluidas posibles uniones. Es un contador distinto del corte plano y del número de puntos próximos. La [prueba de regresión](../src/control.mjs) vigila la proximidad y los cruces con las medias. Un resultado satisfactorio de esa prueba es compatible con un forro que todavía se cruza. Cada pareja reportada tampoco equivale a un defecto visible.

**Siguiente prueba.** Construir la enagua desde la envolvente interior de los pliegues por ángulo y altura. Marcar las costuras que deben coincidir. Probar una separación inicial de 2–4 mm como hipótesis de trabajo, registrar la distancia con signo y exigir cero cruces fuera de las uniones en el patrón. Repetir con la malla vestida, las 202 poses de control y muestras más densas cerca de las rodillas. Unas pocas secciones nunca garantizan separación en toda la superficie.

[![Sección de la tela y el forro. Los círculos indican cruces de los contornos](corte.png)](Cortes.html)

## 4. La pérdida de volumen de la manga es local

En la manga derecha medí el área vectorial de un anillo de 72 puntos a la altura del codo y el volumen algebraico de una banda de 12 intervalos, cerrada temporalmente por sus extremos. En la pose base son 8368 mm² y 344,18 cm³. Durante las 97 muestras de `Idle` el área se conserva entre el 98,8 y el 99,3 %. En las 49 de `Wave` baja al 80,1–89,0 %. La zona abullonada del antebrazo, comprendida entre los anillos 80 y 98, conserva aproximadamente el 100 % de su volumen local.

| Wave a 0,60 s | Área del codo | Volumen de banda | P95 de aristas del codo | P95 del galón del hombro |
| --- | ---: | ---: | ---: | ---: |
| Mezcla lineal de huesos del GLB | 80,1 % | 64,3 % | 1,48× | 1,68× |
| Cuaterniones duales con los mismos pesos | 98,4 % | 77,6 % | 1,62× | 2,05× |
| Correctivo radial local del 10 % | 96,9 % | 75,1 % | 1,55× | 1,68× |
| Hueso auxiliar de giro intermedio | 95,4 % | 74,1 % | 1,57× | 1,68× |

**Solo la primera fila está en el GLB.** Las demás son ensayos matemáticos en memoria, sin exportar avatares ni validar su apariencia. El percentil 95 describe un estiramiento alto entre las aristas de más de 1 mm. Un valor mayor indica más alargamiento. El volumen algebraico puede reducirse por cancelación de pliegues. No mide el volumen anatómico ni el de toda la manga. El pellizco de la axila y el codo son regiones diferentes. [Cálculo](manga.py) · [Todas las claves](manga.json) · [Vistas del hombro](../comprobaciones/mangas.png)

La [mezcla por cuaterniones duales](https://users.cs.utah.edu/~ladislav/dq/) explica por qué la opción [Preservar volumen de Blender](https://docs.blender.org/manual/en/5.0/modeling/modifiers/deform/armature.html) es útil para diagnosticar un codo. En este uniforme empeoró el galón. Probaría primero pesos comunes en los bordes cosidos y un correctivo local esculpido para la flexión del codo. La [deformación según la pose](https://www.scribblethink.org/Work/PSD/PSD.pdf) permite separar el efecto de la articulación del resto del brazo. Para conservar el resultado en otros reproductores comprobaría que cada clip incluye una pista de pesos para ese correctivo. Las 34 formas actuales no desplazan vértices de `Dress`.

## 5. Qué hace el motor y qué llega al GLB

El escalón que levantaba media falda al correr tenía una causa concreta. Dos vértices contiguos recibían el movimiento de muslos opuestos. El [ajuste para dobladillos cortos](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/core/garments/short-hem.ts) comparte esa influencia. Las posiciones y materiales de ambos GLB son idénticos. Solo difieren los índices y pesos de huesos. En el peor segmento de la zona inferior, la relación de longitud animada a longitud base a 0,40 s baja de 35,716× a 2,293×. A 0,70 s baja de 28,148× a 1,930×. Son máximos locales. [Antes](../comprobaciones/carrera-antes.png) · [Después](../comprobaciones/carrera-despues.png)

El [ajuste de Ara](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/three/skirt-legs.ts) aproxima muslos y pantorrillas con cápsulas de radio variable. Calcula la caída a partir de la separación de las piernas y la flexión de las rodillas. Aparta puntos de la tela de esas cápsulas. La falda corta con pesos compartidos conserva la mitad de la separación del movimiento esquelético al aplicar la corrección adicional.

**Prueba de memoria del movimiento.** Para cada instante de carrera comparé un salto directo con cuatro recorridos, avanzando, retrocediendo, saltando entre instantes y repitiendo la pose. Evalué los 25 916 vértices del panel exterior en cada paso y comprobé que las matrices finales eran idénticas.

| Tiempo | Diferencia máxima entre recorridos, GLB | Diferencia entre recorridos, Ara CPU | Máximo entre Ara CPU y GLB en la misma pose |
| --- | ---: | ---: | ---: |
| 0,40 s | 0 mm | 0 mm | 41,55 mm |
| 0,70 s | 0 mm | 0 mm | 23,71 mm |

Las dos primeras columnas confirman que el historial probado no cambia la pose. La última confirma que el ajuste de Ara sí mueve la prenda. Esta comprobación usa el cálculo en CPU del visor, sin leer la GPU, ni integrar tiempo físico. El código de esta ruta no guarda velocidad, deformación previa o contacto entre capas. Para observar retraso, oscilación o asentamiento después de una frenada hace falta un componente adicional. [Ensayo](trayectoria.mjs) · [Tiempos, controles y diferencias](trayectoria.json) · [Muestras de Walk y Run](../comprobaciones/motores-despues.json)

El formato [glTF 2.0 define cómo mezclar las matrices de los huesos](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#skins). Las [animaciones del formato básico](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#animation) pueden incluir transformaciones y pesos de formas. Un visor estándar no ejecuta por sí solo el código de Ara, un modificador de Blender ni un controlador de ángulos. Para movimientos conocidos se pueden convertir correctivos en pistas de animación y [comprobar la exportación de Blender](https://docs.blender.org/manual/en/5.0/addons/import_export/scene_gltf2.html). Para poses nuevas hay que evaluar esa lógica en tiempo real.

## 6. Qué impide que el acabado se vea como la ilustración

Cinco materiales, piel, cara, pelo, zapatos y vestido, declaran `KHR_materials_unlit`. Suman 340 698 de los 348 094 triángulos, el 97,9 %. Es una proporción de geometría, independiente del área que ocupa en pantalla. [Khronos define este acabado](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_unlit/README.md#definition) para usar el color base sin aplicar iluminación de escena. Girar una luz no modelará los pliegues de estos materiales en un reproductor que respete la extensión.

El [atlas de Camelia](../src/patron.py) resume los colores de cada pieza en dos ejes de variación. El color y las sombras ya pintadas se conservan a bajo coste. Las coordenadas UV de la prenda indican qué color leer en esa paleta. Puntos físicamente alejados pueden compartir exactamente la misma coordenada.

| Panel | Vértices del GLB | Pares UV únicos | Coordenadas compartidas por puntos separados más de 10 cm en altura | Mayor separación vertical con la misma UV |
| --- | ---: | ---: | ---: | ---: |
| Falda exterior | 25 916 | 4204 | 373 | 377,4 mm |
| Manga derecha | 8025 | 7007 | 40 | 152,3 mm |
| Paño derecho de la capa | 2400 | 574 | 21 | 155,9 mm |

**Consecuencia para el pintado.** Aunque se agrandara el atlas actual de 1024 × 1024, una sola coordenada seguiría apuntando a un único lugar. Para oscurecer la tela debajo del cinturón sin tocar otra zona, hay que [desplegar las UV por costuras](https://docs.blender.org/manual/en/5.0/modeling/meshes/uv/unwrapping/seams.html) en las áreas que requieran sombras propias. Conservaría la paleta para ribetes y piezas pequeñas. Dejaría una textura de color compatible con el GLB y evaluaría [MToon](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_materials_mtoon-1.0/README.md) en un reproductor compatible para controlar máscaras de sombra, brillos y contorno. Antes de añadir luz dinámica habría que separar las luces que ya están pintadas para evitar duplicarlas. [Medición de materiales y UV](materiales.json) · [Código](materiales.mjs)

**Rostro y pelo.** En la [vista de tres cuartos](../modelo/cuatro-vistas.png), el flequillo tapa parte del ojo lejano. El párpado resulta más inclinado y las comisuras más rectas que en la [referencia](../referencias/Aster.png). Lo trataría como una observación artística. Probaría los [controles de ojos y boca](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/core/looks/anime/face.ts) y revisaría después los extremos de los [mechones](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/core/looks/anime/hair.ts) y la repetición del [brillo pintado](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/core/looks/anime/paint.ts). El generador define pelo y cara en superficies distintas. Mover un ojo puede cambiar su oclusión.

## 7. Qué herramientas añadir y en qué orden

El [formato de paquetes de Ara](https://github.com/nglmercer/3d-gen/blob/91ccd6c/src/core/packs/format.ts#L21-L31) admite 120 000 puntos por prenda. El uniforme ya usa 100 393, el 83,7 %. Quedan 19 607. Los botines y medias usan otros 33 773 en otra prenda. En el uniforme empaquetado hay 268 componentes conectados por índices de posición y 6560 aristas de borde. El paño, el galón, el forro, la falda y el cinturón de la muestra son componentes distintos. El recuento se hace antes de separar vértices por UV, sin soldar posiciones coincidentes. Incluye botones y adornos intencionalmente independientes. No equivale a 268 errores.

El paquete completo ocupa 6 173 988 unidades de texto de las 32 000 000 aceptadas. La malla empaquetada del uniforme ocupa 3 072 094 bytes y su textura 450 325. Cada una tiene un límite de 12 000 000 bytes. El número de puntos está más cerca del límite que el tamaño del paquete. [Medición de topología y límites](paquete.json) · [Lectura del paquete real](paquete.mjs)

| Orden | Trabajo propuesto | Cómo decidir si ayuda |
| --- | --- | --- |
| 1 | Igualar cámara, altura, brazos y manos en una pose de revisión. Aplicar los controles de cuerpo antes de rehacer los cortes de Camelia. | Frente y espalda con marcas de cintura, bajo y capa. Como primera meta propongo menos de 2 puntos de error de altura y menos del 10 % relativo de error de ancho. Volver a medir el perfil. |
| 2 | Hacer que el forro siga la superficie interior de cada pliegue. Unificar el movimiento de capas que comparten costura. | Inspeccionar [cortes](Cortes.html) y cruces tridimensionales en el OBJ y en ambas versiones de reproducción. Revisar hendiduras, tela estirada y contactos de las medias. |
| 3 | Probar pesos por panel, un hueso auxiliar o un correctivo local del codo. Reajustar gola y hombros sobre la piel final. | Volver a medir área, volumen de banda y P95 del galón en ambos brazos. Revisar axilas y costuras desde atrás. Un aumento aislado del área no garantiza una mejora. |
| 4 | Añadir UV espaciales a los paneles grandes, sombras de contacto, mechones de tamaño variable y una pose facial de control. | Pintar una marca de prueba cerca del cinturón y verificar que ninguna otra zona la recibe. Revisar los ojos al girar y parpadear. |
| 5 | Probar dinámica secundaria de forma opcional después de corregir la malla inicial. | Con la misma animación, comparar movimiento rápido y lento, frenada, repetición y cambio de dirección. Medir retraso, reposo, penetraciones, memoria y tiempo por cuadro. |

**Para los clips conocidos**, empezaría en Blender con una malla de simulación ligera, continua y sin adornos. Fijaría el cinturón, las clavículas y los puños mediante [grupos de anclaje](https://docs.blender.org/manual/en/5.0/physics/cloth/settings/shape.html). Ajustaría [flexión, compresión y amortiguación](https://docs.blender.org/manual/en/latest/physics/cloth/settings/physical_properties.html) después de eliminar los cruces. Probaría [colisiones y autocolisiones](https://docs.blender.org/manual/en/5.3/physics/cloth/settings/collisions.html) y transferiría el movimiento a la malla visual mediante [Surface Deform](https://docs.blender.org/manual/en/latest/modeling/modifiers/deform/surface_deform.html). Verificaría la transferencia y la repetición del ciclo antes de convertir poses clave en huesos o formas animadas para GLB.

**Para movimiento en vivo**, sería razonable comparar una malla auxiliar de baja resolución con restricciones de estiramiento y flexión, por ejemplo [XPBD](https://mmacklin.com/xpbd.pdf), frente a una solución más barata de huesos y correctivos. Los [resortes de VRM](https://github.com/vrm-c/vrm-specification/blob/master/specification/VRMC_springBone-1.0/README.md) son candidatos para los colgantes y algunos mechones en reproductores compatibles. Una cadena por sí sola no impone las costuras ni el contacto entre todos los pliegues de una falda. Ninguna de estas simulaciones está implementada en el modelo de control.

## Repetir el diagnóstico

Las dos páginas se leen directamente desde el disco. Mantén la estructura de carpetas. En el fork, crea primero los archivos fuente del uniforme, el molde, el GLB y los datos de Ara siguiendo la [guía de reproducción](https://github.com/nglmercer/3d-gen/blob/demo/aster/examples/atelier/README.md). El kit local ya los incluye. Usa la raíz de `3d-gen` con sus dependencias instaladas. Para el kit externo cambia la primera línea por `D=../Anime3D/Aster/diagnostico`.

```sh
D=examples/atelier/diagnostico
node "$D/medir.mjs" --check
node "$D/materiales.mjs" --check
node --import tsx "$D/paquete.mjs" --check
node --import tsx "$D/controles.mts" --check
node --import tsx "$D/trayectoria.mjs" --check
python3 -B "$D/patron.py" --comprobar
python3 -B "$D/manga.py" --comprobar
node "$D/informe.mjs" --check
node "$D/probar.mjs"
```

Los dos programas de Python requieren NumPy. El medidor de imágenes y el generador del informe usan `sharp` y `marked` de Ara. Las dos capturas de ejemplo se conservan como referencia visual. La última prueba necesita las dependencias de `visor` y Chromium de Playwright. Los indicadores `--check` y `--comprobar` preservan los informes. Omítelos solo para regenerarlos en una copia de trabajo. Las huellas, celdas UV, grupos de vértices, cortes y bandas de búsqueda están calibradas para Camelia. Tras cambiar el patrón o la pose puede ser necesario volver a identificar cada región. La prueba de interfaz también comprueba el conjunto de referencia.

No se generó una nueva versión artística para este diagnóstico. El modelo de control conserva los cuatro clips y la comparación entre los pesos originales y compartidos.
