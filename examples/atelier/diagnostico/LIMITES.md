# Aster · Qué cambia al vestir y mover el personaje

En reposo, el patrón y las proporciones del cuerpo determinan cómo cae el uniforme. Al correr, los pesos de la falda pueden formar un escalón en el bajo. Además, la corrección del visor puede empujar varias capas hacia la misma superficie. Para aislar cada efecto, compara [el modelo y sus controles](../README.md) en la misma pose.

[Comparar el dibujo](Comparar.html) · [Cortar el patrón](Cortes.html) · [Ver las mediciones](../comprobaciones/resumen.json) · [Seguir las ocho incidencias](../BACKLOG.md)

**P36** corresponde a Atelier `1e92c631c9b0` y Lirio `2966bf128659`. El [ajuste de la coronilla y la nuca](coronilla.json) cambió atributos de 18.858 vértices del pelo de Atelier respecto a P30 (`791094dedbf8`). Las demás superficies y el GLB de Lirio se mantuvieron iguales.

Las mediciones de imagen usan la [lámina de Atelier](../modelo/cuatro-vistas.png) `098ce680f74a` y el [retrato](../modelo/rostro.png) `5a850de0fda0`. El [patrón](patron.json) y el [ensayo de costuras](costuras.json) usan el mismo OBJ de uniforme `48ab46ece7aa`. Los identificadores son los primeros doce caracteres de cada SHA-256. Los ensayos emplean el mismo patrón sobre dos cuerpos. La imagen de cada postura, la separación en milímetros y el número de intersecciones miden aspectos distintos.

## 1. Silueta en cuatro vistas

[![Vista frontal con las cotas del cinturón y el bajo](silueta.png)](Comparar.html)

En [Comparar](Comparar.html), elige **Superponer** y mueve el control de mezcla. Empieza por las botas en tres cuartos y de perfil. Son las dos franjas con menor coincidencia en P36. Luego alterna las imágenes para revisar la nuca, el broche, los pliegues y el borde de la esclavina en la [pose Reference](../src/referencia.mts).

Para alinear la [hoja original](../referencias/Aster.png) y el [render de Cycles](../modelo/cuatro-vistas.png), se iguala la altura de coronilla a suela y se centra cada silueta completa en horizontal. Se conserva la relación de aspecto. La **intersección sobre unión** (IoU) divide el área común entre el área que ocupa al menos una de las dos siluetas. El color, los rasgos y las costuras internas quedan fuera de esta métrica.

| Vista | [IoU inicial](https://github.com/nglmercer/3d-gen/blob/a7d6edf2c7ecfa340683d06983bd8c280ac10718/examples/atelier/modelo/cuatro-vistas.png) | IoU P28 | IoU P30 | [IoU P36](registro.json) | Cambio desde el inicio en puntos | Ancho de cabeza¹ | Ancho del bajo¹ |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Frente | 68,637 % | 88,034 % | 87,971 % | 88,002 % | +19,365 | −1,57 % | −0,54 % |
| Tres cuartos | 66,627 % | 85,055 % | 85,071 % | 85,026 % | +18,399 | +5,05 % | +3,57 % |
| Perfil | 71,497 % | 85,479 % | 85,490 % | 85,517 % | +14,020 | +2,04 % | +4,06 % |
| Espalda | 70,399 % | 87,109 % | 87,124 % | 86,706 % | +16,307 | −2,43 % | +1,70 % |

¹ Diferencia relativa de P36 respecto al dibujo, tras dividir cada ancho por la altura de su figura. El signo positivo indica mayor anchura en la malla. Las columnas de P28 y P30 corresponden a las láminas `9fb4107e8a52` y `e24c2845cce8`, respectivamente.

Entre P30 y P36 la IoU subió 0,031 puntos porcentuales de frente y 0,027 de perfil. Bajó 0,045 puntos en tres cuartos y **0,418 de espaldas**. La franja de la cabeza de perfil (0–15 % de la altura) pasó del 79,650 % al 80,395 %. En P36, la franja de las botas (87–100 %) alcanza el 76,064 % en tres cuartos y el 79,908 % de perfil.

El ajuste del pelo puede cambiar las medidas de la ropa en la imagen porque la escala y el centrado dependen de la silueta completa. Por ejemplo, en P36 la figura ocupa 1.095 píxeles de alto de frente y 1.094 de espaldas. El bajo mide 272 píxeles de ancho en ambas vistas.

Los rasgos internos se miden por separado. En los [retratos de tres cuartos](rasgos.json), el desnivel entre los centros de los iris equivale al 4,665 % de la altura de la cabeza en el dibujo y al 0,087 % en el modelo. Para revisar también la sonrisa, la flor y el pendiente, consulta el [estudio de rasgos](RASGOS.md).

La cámara ortográfica abarca 1,79 m en vertical, con el centro a 0,84 m del suelo. La lámina de 1.160 píxeles de alto usa giros de 0°, 37°, 90° y 180°. En el [barrido independiente de 13 ángulos](registro.json), a 812 píxeles de alto, el máximo se obtuvo a 36° (85,149 %), frente al 85,083 % a 37°. Se mantuvieron los 37° para comparar la lámina con el visor y las pruebas de pintura. El cambio desde la primera versión incluye los efectos de la pose, la cámara y la malla.

Para separar la figura del fondo, [siluetas.mjs](siluetas.mjs) toma la mediana de cada canal en los 36 × 36 píxeles de la esquina superior izquierda. Los fondos RGB son (254, 254, 254) en el dibujo y (240, 243, 248) en el render. Se conserva un píxel si `max(|ΔR|, |ΔG|, |ΔB|) > 22`, con canales de 8 bits. Por ejemplo, (218, 243, 248) difiere del segundo fondo en 22 niveles y queda fuera. Con rojo 217 ya entra. Se centra cada figura una sola vez en una cuadrícula de 500 × 1.000 píxeles. Todas las franjas comparten esa alineación.

| Umbral RGB | Dibujo en tres cuartos | Modelo a 37° | Dibujo de perfil | Modelo de perfil |
| ---: | ---: | ---: | ---: | ---: |
| 14 | 16,45 % | 16,53 % | 16,20 % | 16,53 % |
| 22 | 15,66 % | 16,45 % | 16,21 % | 16,54 % |
| 32 | 15,66 % | 16,47 % | 16,21 % | 16,47 % |

Los anchos de cabeza incluyen pelo y adornos y se expresan como porcentaje de la altura completa de cada figura. Algunos mechones claros se confunden con el fondo según el umbral. En [medidas.json](medidas.json), `sensitivity` repite las cotas a 14, 22 y 32. La IoU publicada usa solo 22.

## 2. Patrón y cuerpo

[![Sección horizontal de las capas y el cuerpo](corte.png)](Cortes.html)

La prenda se construye sobre un molde sin tacón. Después se adapta al cuerpo, al calzado y a la pose. El [ensayo de proporciones](controles.json) usa el [paquete de P36](paquete.json) y la receta de Atelier. Al subir `animeProportions` de 0 a 1 sin cambiar los demás controles, el cinturón se estrecha más que la falda. En los tres casos la figura mide 1.682,175 mm en la pose de enlace (A). La coronilla queda 1,622 mm más baja que en P30 y los anchos de la ropa se conservan.

| `animeProportions` | Ancho del cinturón | Ancho de la falda | Ancho de la capa |
| ---: | ---: | ---: | ---: |
| 0 | 287,937 mm | 534,569 mm | 506,602 mm |
| 0,5 | 225,116 mm | 476,983 mm | 454,644 mm |
| 1 (Atelier) | 162,406 mm | 419,452 mm | 402,686 mm |

El control de [proporciones ilustradas](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/docs/illustrated-body.md) modifica el tronco, las piernas y sus prendas antes de situar el esqueleto. El control general `proportions` también puede cambiar la estatura. Al fijar solo este último en 1 sobre la receta de Atelier, la altura pasa a 1.687,624 mm y el cinturón mide 156,116 mm de ancho.

La tabla siguiente compara el dibujo con la silueta de P36 en la pose `Reference`. Cada cota se expresa como porcentaje de la altura de su figura.

| Cota | Dibujo de frente | P36 de frente | Dibujo de espaldas | P36 de espaldas |
| --- | ---: | ---: | ---: | ---: |
| Ancho de cinturón | 9,53 % | 9,59 % | 9,15 % | 9,60 % |
| Ancho de capa | 22,37 % | 21,64 % | 22,13 % | 21,66 % |
| Altura del cinturón desde la coronilla | 31,09 % | 31,42 % | 31,39 % | 31,35 % |
| Nivel del bajo desde la coronilla | 51,96 % | 52,05 % | 52,52 % | 52,01 % |

El nivel del bajo usa el comienzo del hueco persistente entre las piernas. La manga oculta parte del cinturón de lado, por lo que solo se evalúa su anchura en frente y espalda. El dibujo da dos anchuras de cinturón distintas. En proyección ortográfica, el cinturón del modelo mide 162,406 mm de ancho tanto de frente como de espaldas. Esta diferencia acota la fidelidad posible.

La [proyección de perfil a 90°](patron.json) mide la profundidad completa de cada pieza en `Reference`, incluidas las partes ocultas. El cinturón alcanza 170,091 mm, la esclavina con ribete y forro 221,168 mm y la falda exterior 354,357 mm. En la pose de enlace, las profundidades de la esclavina y la falda son 221,689 y 354,282 mm, respectivamente.

Según las [cotas originales](medidas.json), el mayor desfase vertical corresponde al bajo trasero, 0,504 puntos porcentuales más alto en la malla. El [segundo cuerpo](../modelo/lirio.png) usa el mismo uniforme y otro ajuste. [Lirio](../modelo/Lirio.params.json) lleva `animeProportions` en 0,87 y [Atelier](../modelo/Atelier.params.json) en 1. Lirio también cambia estatura, peso, musculatura y el control general `proportions`. Para aislar el efecto de las proporciones ilustradas hay que variar únicamente `animeProportions` sobre Atelier. La [receta humana](../modelo/Humano.params.json) y la [receta de control anime](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/examples/anime/aster.params.json) conservan el cuerpo estándar y el vestuario de catálogo.

## 3. Forro, galones y pliegues

Los dos galones dorados y la vuelta de la tela forman parte del paño de las 22 tablas. La enagua sigue la envolvente interior de los pliegues y su frunce avanza hacia dentro. Las [filas de costura](../src/costuras.json) sitúan los galones en las filas 38–41 y 46–50 del panel 82 y la vuelta del bajo en las filas 56–61. La enagua se fija por la fila 0 del panel 105.

En el OBJ original, la [prueba de costuras](costuras.py) compara los 50.996 triángulos del paño con los 4.356 del forro. Ensaya las dos diagonales de los cuadriláteros de cada panel, incluida la fila de fijación. En las [cuatro combinaciones](costuras.json) se registraron cero intersecciones y una distancia mínima de 8,217 mm desde los vértices del forro hasta la superficie exterior. El detector sí identificó la cara de prueba que atraviesa el paño. Véase también la [construcción de los pliegues](PLIEGUES.md).

En el GLB de Atelier, los [cinco cortes horizontales](Cortes.html) mantienen la separación entre paño y enagua. La menor distancia entre contornos fue de 6,631 mm en reposo y 6,640 mm en el fotograma 10 de Idle. Cada plano conserva su altura relativa dentro de la enagua. Los cortes miden los contornos en ese plano y pueden pasar por puntos distintos de la tela al cambiar la pose.

La verificación en movimiento incluye las claves de Idle, Walk, Run y Wave, el final fraccionario de Walk, muestras intermedias y la pose de comparación. Para cada instante se miden los 2.376 vértices del forro y se comprueban las intersecciones de triángulos entre las capas, las medias y los guantes.

| Cuerpo y reproducción | Poses | Mínimo del forro al paño | Mínimo radial con signo | Poses con cruces¹ |
| --- | ---: | ---: | ---: | ---: |
| [Atelier · GLB](../comprobaciones/capas.json) | 219 | 6,085 mm | +10,021 mm | 0 |
| Atelier · Ara | 219 | 6,085 mm | +10,020 mm | 0 |
| [Lirio · GLB](../comprobaciones/lirio/capas.json) | 219 | 6,059 mm | +10,776 mm | 0 |
| Lirio · Ara | 219 | 5,731 mm | +10,776 mm | 0 |

¹ El [ensayo de capas](../src/capas.py) mide el paño frente al forro, ambos frente a medias y guantes, y los cruces de cada tejido consigo mismo. También compara el bordado y el cordón libre con ambos tejidos y el cordón con los guantes. El mínimo radial compara las superficies en una misma dirección desde el interior. Un valor positivo sitúa el forro más adentro. La distancia de vértice a cara y la diferencia radial responden a preguntas distintas.

**Qué pasa bajo el cinturón.** En el GLB sin corrección se estudiaron 203 claves de movimiento y una muestra de la pose estática. En [Atelier](cordon-Atelier.json) y [Lirio](cordon-Lirio.json) se detectaron cero autocruces del paño o el forro y cero cruces de los extremos libres del cordón (146–155) con esas dos superficies. El anclaje 145 atraviesa el paño en la cintura. El máximo de pares de triángulos en ese encuentro fue 91 y 87 respectivamente.

La [prueba de faldones](faldones.py) separa también la sujeción de los faldones 106–115 a las dos primeras filas de cuadriláteros del panel 82. Los contactos de esa unión figuran en `sujecion`. El resto se cuenta en `pares`, incluidos todos los cruces con manga y guante. En [Atelier](faldones-Atelier.json) y [Lirio](faldones-Lirio.json), `pares` queda vacío en las 204 poses de cada cuerpo. Los 25 puntos del borde superior del bordado 116 se mantienen entre 0,449 y 1,399 mm del faldón 111 en Atelier y entre 0,341 y 1,324 mm en Lirio. El límite de ajuste de 2 mm se aplica a esa costura. Estas pruebas cuentan cruces estrictos y dejan fuera tangencias, caras coplanares y posturas entre las muestras.

## 4. Manga, hombro y volumen

En la pose de saludo a 0,60 s, la banda del codo de Atelier conservaba el 74,32 % del volumen de enlace con el ajuste automático. Con cuatro articulaciones auxiliares, dos de hombro y dos de codo, conserva el 93,59 %. En Lirio pasa de 74,58 % a 94,21 %. La medida cierra temporalmente la banda de la manga con dos tapas. El [ensayo de deformación](manga.json) compara también el método de [cuaterniones duales](https://users.cs.utah.edu/~ladislav/dq/) y una expansión radial simple. La expansión eleva el volumen hasta el 111,21 % en esa misma pose y ensancha el pliegue del codo.

La [prueba bilateral](MANGAS.md) añade un gesto de estrés con los dos brazos en alto a una copia. La versión distribuida conserva sus cinco acciones. Se lanzan 252.784 rayos por cuerpo. Los controles detectan piel por delante de la ropa en 5.606 y 7.496 rayos. El ajuste final da cero en ambos cuerpos y no hay rayos sin cobertura textil. La máscara adicional de 440 puntos se limita al brazo superior y la costura contigua. La [prueba de la capa y el corbatín](capa.json) contrasta 21 parejas de superficies en 205 poses por cuerpo, sin cruces detectados.

En tres cuartos, una mano y la falda pueden coincidir en la imagen aun cuando hay espacio entre ambas en 3D. El [control de guantes](MANGAS.md#guantes-en-la-pose-de-referencia) separa el cruce de triángulos de la distancia muestreada. En `Reference` se comprobaron ambas manos en cada personaje. El menor hueco muestreado hasta la falda fue de 40,33 mm. El ajuste de muñecas y dedos afecta solo a esa pose.

**Adornos del hombro.** El [estudio de 73 poses](adornos.json) mide el galón y la tachuela de cada hombro respecto al raso en el que se insertan. En la pose de referencia queda un 7,82 % del área muestreada del galón bajo la superficie en ambos hombros. La tachuela tiene un 3,99 % y un 3,40 % bajo el raso, incluida la cara posterior. Estos encuentros no entran en el recuento de cruces entre la capa y la manga. La cinta y los broches todavía atraviesan el raso en su unión. Para inspeccionar un cambio usa `python3 -B diagnostico/adornos.py modelo/Atelier.glb --todo` desde la carpeta del ejemplo.

## 5. Motor y física durante la carrera

**La falda sigue a los huesos.** Si dos puntos vecinos pasan a depender de muslos opuestos, al adelantar una pierna cada mitad sube por separado. [El control de Blender](../comprobaciones/carrera-antes.png) ya usa las 64 anclas del nuevo patrón. El escalón se reduce, pero el muslo sigue atravesando la tela. Para [la toma corregida](../comprobaciones/carrera-despues.png) se conserva el archivo completo y se sustituyen solo los índices y pesos de influencia de los vértices del vestido. [La comparación de binarios](../src/pareja.mjs) comprueba esa condición antes de medir.

| Cuerpo | Carrera | Estiramiento de arista, control → actual | Desnivel extra, control → actual |
| --- | ---: | ---: | ---: |
| Atelier | 0,40 s | 4,063× → 1,707× | 7,64 → 10,46 mm |
| Atelier | 0,70 s | 2,557× → 1,699× | 8,22 → 10,26 mm |
| Lirio | 0,40 s | 3,625× → 1,715× | 7,08 → 10,39 mm |
| Lirio | 0,70 s | 2,284× → 1,704× | 8,05 → 10,32 mm |

El estiramiento máximo divide la longitud animada de cada arista por su longitud en reposo y conserva el peor cociente. Un valor de 1 mantiene la longitud. Se miden 34.756 aristas de Atelier y 35.087 de Lirio en los últimos 117 mm, seleccionadas en las posiciones de enlace del GLB. Las posiciones animadas se calculan por separado en Blender y en Three.js. Si la selección se repite sobre la malla importada, una variación inferior a una micra puede cambiar qué caras quedan justo en el límite.

El desnivel mide la variación vertical adicional entre vecinos. En ambas zancadas aumenta unos milímetros al levantar los pliegues. En Atelier, los cruces de tela exterior y forro con las piernas pasan de 707 y 602 pares de triángulos a cero. En Blender se detectaron cruces en 57 de las 203 poses de cada control y en ninguna de las 203 poses de cada versión corregida. El peor estiramiento en todo el recorrido baja de 4,063× a 1,732× en Atelier y de 3,625× a 1,738× en Lirio.

**El GLB lleva movimiento secundario.** El vestido declara `flared` y `swingHem`. El [anillo de 16 articulaciones](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/src/core/garments/hem-rig.ts) distribuye la elevación alrededor de la pelvis. El [cálculo de la respuesta](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/src/core/anim/hem-motion.ts) conecta vecinos con resortes y amortiguación. Reconstruye 20 pasos anteriores a unos 60 Hz a partir del tiempo del clip. Al cambiar el sentido de reproducción, saltar a un instante o pausar, [las posiciones vuelven a coincidir](trayectoria.json). Las rotaciones se hornean como [animaciones](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#animation) y se reproducen con el [esqueleto de glTF](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#skins).

**Qué aporta la inercia.** El [ensayo](inercia.py) conserva los pesos y cambia solo las pistas del bajo. Compara el movimiento horneado con el apoyo instantáneo de los muslos y con el bajo fijo a la pelvis. En Run, la mediana del tiempo adicional para volver a media apertura es 39,82 ms en los 16 sectores de ambos cuerpos. Frente al apoyo instantáneo, el desplazamiento máximo medido es 21,55 mm en [Atelier](inercia-Atelier.json) y 21,75 mm en [Lirio](inercia-Lirio.json). A 0,40 y 0,70 s, tanto el movimiento horneado como el instantáneo dan cero cruces entre paño y medias. Con el bajo fijo aparecen 986 y 563 pares en Atelier y 950 y 550 en Lirio. Estos dos instantes permiten distinguir el efecto del apoyo del efecto del retardo.

**Ara aporta una corrección opcional.** [SkirtLegs](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/src/three/skirt-legs.ts) aproxima las piernas mediante cápsulas. Aplicar toda esa corrección sobre la falda que ya comparten los muslos comprimía varias capas. En Atelier se detectan 530 pares de triángulos de tela y forro que se cortan a 0,40 s y 84 a 0,70 s al forzar la corrección completa. La prueba separa las dos capas incluso con los galones presentes.

El [ensayo de empuje](empuje.json) mantiene la pose y escala el vector del ajuste, desde el GLB hasta la corrección completa. Solo cuenta autocruces estrictos del paño exterior. En el cierre del paso de Lirio, aplicar la mitad del empuje todavía invierte un pliegue. Por eso los grupos que utilizan el anillo animado conservan el 75 % de la posición calculada por el esqueleto y reciben el 25 % de la corrección, tanto en CPU como en el shader. La falda compartida sin anillo mantiene el reparto anterior a partes iguales.

| Paño de Lirio al caminar | Solo GLB | 25 % | 50 % | 75 % | 100 % |
| --- | ---: | ---: | ---: | ---: | ---: |
| Inicio | 0 | 0 | 4 | 16 | 732 |
| Final a 1,075 s | 0 | 0 | 4 | 16 | 727 |

Son pares de triángulos, no el número de pliegues. Los cálculos de sensibilidad se hacen sobre posiciones float32. Cruces casi tangentes pueden cambiar entre muestras muy próximas. En los picos de carrera, el [programa](empuje.py) coteja la extrapolación al 100 % con otra ejecución directa del corrector. La diferencia es inferior a 0,001 mm. En la [prueba de trayectoria](trayectoria.json) de Atelier el desplazamiento máximo entre el GLB y Ara es de 7,40 y 3,81 mm a 0,40 y 0,70 s. Cada modo reproduce su propia posición con independencia del recorrido. Las [pruebas de reproducción](../players/v2/README.md) separan lo que hace cada reproductor.

Un clip nuevo creado fuera de Ara necesita curvas para las articulaciones adicionales. Si el motor de destino solo anima las piernas, esas pistas quedan sin movimiento. El vestido carece de simulación continua de tela, viento y autocolisión general. No se ha validado cualquier postura arbitraria ni un rig al que se hayan quitado huesos.

## 6. Acabado de la tela y el rostro

El [atlas del uniforme](materiales.json) tiene 2.048 × 2.048 píxeles. Las dos piezas de la capa, las dos mangas y la falda utilizan coordenadas espaciales. La falda tiene 25.978 puntos de textura distintos y 50.996 triángulos, sin triángulos de área UV nula. El dorado y los adornos pequeños aún pueden compartir muestras de paleta. Un trazo sobre una celda compartida puede modificar varios adornos del mismo color.

La [prueba de pintura](marcas.md) usa una copia del archivo. Un punto turquesa se coloca bajo la hebilla y uno frambuesa en la manga. En los [resultados de Three.js](marcas-three.png) y [de Blender](marcas-blender.png) no se detectan cambios superiores a 12 niveles sRGB fuera de las áreas previstas. La diferencia mediana de color del vestido entre reproductores es de un nivel de 255. El percentil 95 es de dos niveles en las zonas de tono uniforme y de 22 en el interior completo, donde las costuras, solapes y filtros de textura producen las mayores diferencias.

La piel, la cara, el pelo, los zapatos y el vestido emplean [KHR_materials_unlit](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_unlit/README.md#definition) en 347.634 de 355.030 triángulos de Atelier y en 297.538 de 304.942 de Lirio. El material `Dress` reúne 194.860 triángulos en cada cuerpo. En ambos, `Gloves` y `Briefs` responden a la iluminación. Un reproductor que ignore la extensión puede iluminar de nuevo las sombras y los reflejos pintados. La [guía de pintura](PINTURA.md) indica qué regiones del atlas permiten un trazo localizado.

La [comparación por rasgos](Rasgos.html) y el [retrato de cuatro vistas](../modelo/rostro.png) permiten comprobar el flequillo, el perfil y el pendiente. La ilustración original usa mechones más finos, un gradiente distinto en los ojos y otro trazo en el contorno de la mandíbula. La forma del ojo lejano y el cruce de los mechones cambian con la cámara. Una cifra global de silueta no captura estos detalles.

## 7. Herramientas y límites para seguir editando

| Objetivo | Herramienta | Cómo comprobar el resultado |
| --- | --- | --- |
| Ajustar la figura | Proporciones ilustradas en Ara y [receta](../modelo/Atelier.params.json) | Superponer frente, espalda y perfil con la misma escala. |
| Mover la cintura o redibujar pliegues | [Patrón de Blender](../src/vestuario.py) y [ajuste al cuerpo](../src/vestido_ara.py) | Reconstruir y revisar cortes, triángulos y las dos poses de carrera. |
| Pintar zonas concretas | [Taller de pintura](PINTURA.md) y [costuras UV](https://docs.blender.org/manual/en/5.0/modeling/meshes/uv/unwrapping/seams.html) | Guardar una copia, importarla como nuevo paquete y revisar los cuatro lados. |
| Probar otra identidad | [Aster y Ren](../estilos/README.md) | Comparar cortes, detalle del pelo, expresiones y coste manteniendo la misma cámara. |
| Probar prendas con vuelo libre | [Colisiones de tela](https://docs.blender.org/manual/en/5.3/physics/cloth/settings/collisions.html) y [Surface Deform](https://docs.blender.org/manual/en/latest/modeling/modifiers/deform/surface_deform.html) | Simular primero en una malla auxiliar continua de baja resolución. Contrastar un ciclo completo con las pruebas de esta entrega. |

El [uniforme](paquete.json) ya ocupa 101.042 de los 120.000 puntos admitidos por prenda. Quedan 18.958. Botines y medias suman otros 33.773 puntos en la segunda pieza. Los 169 paneles del uniforme incluyen bordes abiertos y piezas decorativas. Si interesa simularlos, conviene transferir la deformación desde una superficie continua, fijar la cintura y verificar la tensión en el retorno del bajo. Para interacción en vivo se podría evaluar [XPBD](https://mmacklin.com/xpbd.pdf) sobre esa malla auxiliar. Son vías para ampliar el sistema fuera de los clips ensayados.

## 8. Reproducir las mediciones

Estas órdenes revisan los PNG publicados sin renderizar ni modificar los resultados. Ejecútalas desde la raíz del repositorio tras instalar las dependencias de Node según la [guía de instalación](../README.md#run-it).

```sh
D=examples/atelier
node "$D/diagnostico/medir.mjs" --check
node "$D/diagnostico/rasgos.mjs" --check
bash "$D/diagnostico/mediciones.sh" --todo --plan
```

La última orden imprime el plan. Para reconstruir y volver a medir toda la entrega, usa una copia de trabajo de `demo/aster` con los recursos de Ara, Python 3, NumPy, Blender y Chromium de Playwright. Esta secuencia sustituye los archivos generados. El barrido de cámara necesita el historial de Git para recuperar el control de `a7d6edf2`.

```sh
D=examples/atelier
export HILOS=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
bash "$D/src/rebuild.sh" --from-source --blend
bash "$D/src/check.sh"
bash "$D/src/falda.sh"
bash "$D/src/renderizar.sh"
bash "$D/diagnostico/mediciones.sh" --todo
bash "$D/src/angulos.sh"
node "$D/src/resumen.mjs" --check
```

[mediciones.sh](mediciones.sh) permite repetir un módulo concreto. Por ejemplo, `--superficies --rapido` guarda un sondeo parcial en `out/` y deja intactos los informes completos. El módulo `--mangas` incluye la prueba de los adornos de ambos hombros en 73 poses. Para examinar el ensayo con Cheer, consulta [MANGAS.md](MANGAS.md). Para repetir las comparaciones entre reproductores, sigue las [instrucciones de la prueba](../players/v2/README.md).

El último comando contrasta las huellas y las mediciones con el resumen publicado. Si has cambiado la prenda, genera primero el resumen con `node "$D/src/resumen.mjs"` y revísalo antes de repetir `--check`. Los paneles, las ventanas de búsqueda y los límites numéricos pertenecen a esta versión de Camelia.
