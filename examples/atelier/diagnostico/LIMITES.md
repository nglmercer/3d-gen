# Aster · Qué cambia al vestir y mover el personaje

El escalón al correr nacía en los pesos de la falda. El patrón y las proporciones del cuerpo explicaban gran parte de la diferencia en reposo. El visor añadía un tercer problema al empujar varias capas hacia la misma superficie. Las tres causas se pueden aislar con [el mismo modelo y sus controles](../README.md).

[Comparar el dibujo](Comparar.html) · [Cortar el patrón](Cortes.html) · [Ver las mediciones](../comprobaciones/resumen.json) · [Seguir las ocho incidencias](../BACKLOG.md)

## 1. Silueta en cuatro vistas

[![Vista frontal con las cotas del cinturón y el bajo](silueta.png)](Comparar.html)

En **Superponer**, mueve la mezcla entre el dibujo y la malla. El mapa muestra las zonas de cada silueta que se quedan fuera de la otra. Conviene empezar por el pelo de tres cuartos, el borde exterior de la capa de frente y el vuelo posterior de perfil. El pelo conserva más volumen en tres cuartos, la esclavina cae más recta y el borde lateral de la falda se arquea. La hebilla, el lazo y los reflejos también se distinguen dentro del contorno.

La [hoja original](../referencias/Aster.png) y el [render de Cycles](../modelo/cuatro-vistas.png) se alinean por altura de coronilla a suela y por el centro de la máscara completa. Se conserva la relación de aspecto. Para cada píxel se pregunta si pertenece a una silueta, a las dos o a ninguna. El cociente entre el área común y el área ocupada por al menos una de ellas es la **intersección sobre unión**, o IoU. El color, los ojos y las costuras internas quedan fuera de esta métrica.

| Vista | [Primera versión](https://github.com/nglmercer/3d-gen/blob/a7d6edf2c7ecfa340683d06983bd8c280ac10718/examples/atelier/modelo/cuatro-vistas.png) | Actual | Cambio en puntos | Ancho de cabeza¹ | Ancho de bajo¹ |
| --- | ---: | ---: | ---: | ---: | ---: |
| Frente | 68,64 % | 87,21 % | +18,58 | +0,28 % | −0,54 % |
| Tres cuartos | 66,63 % | 85,18 % | +18,55 | +9,52 % | +3,38 % |
| Perfil | 71,50 % | 85,44 % | +13,94 | −5,46 % | +3,87 % |
| Espalda | 70,40 % | 86,49 % | +16,09 | −0,09 % | +1,61 % |

¹ Diferencia relativa respecto al dibujo, tras dividir cada ancho por la altura de su figura. El signo positivo indica mayor anchura en la malla. Los cambios se calculan antes de redondear.

La cámara ortográfica abarca 1,79 m en vertical, con el centro a 0,84 m del suelo. Los giros son 0°, 37°, 90° y 180°. Entre las [13 rotaciones ensayadas](registro.json), 36° y 37° obtienen resultados próximos a menor resolución. Se conservó 37° en el visor, la medición y las pruebas de pintura. La nueva pose `Reference` deja el bordado y los pliegues visibles. También separa el guante de la silueta de la falda. Esta comparación mide el conjunto de pose, cámara y malla. La primera versión usaba otra pose.

En [medidas.json](medidas.json) se comparan tres umbrales de recorte del fondo. En tres cuartos, el ancho de la cabeza dibujada pasa de 16,45 % a 15,66 % de la altura al cambiar el umbral de 14 a 22. Algunos mechones tienen poco contraste. La anatomía tampoco se puede deducir con exactitud de cuatro vistas dibujadas a mano.

## 2. Patrón y cuerpo

[![Sección horizontal de las capas y el cuerpo](corte.png)](Cortes.html)

La prenda se construye sobre un molde. Después se adapta al cuerpo, al tacón y a la pose. En [el ensayo de proporciones](controles.json), subir `animeProportions` de 0 a 0,5 y luego a 1 reduce el ancho del cinturón en pose de enlace de 288,3 a 225,4 y 162,6 mm. Con los mismos cambios, la falda pasa de 534,8 a 477,3 y 419,9 mm. La altura de la figura se mantiene en 1.683,8 mm. El control modifica el tronco, las piernas y sus prendas antes de situar el esqueleto. Está documentado en [Illustrated body proportions](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/docs/illustrated-body.md).

| Cota | Dibujo frontal | Modelo frontal | Dibujo trasero | Modelo trasero |
| --- | ---: | ---: | ---: | ---: |
| Ancho de cinturón | 9,53 % | 9,59 % | 9,15 % | 9,59 % |
| Ancho de capa | 22,37 % | 21,46 % | 22,13 % | 21,46 % |
| Altura del cinturón desde la coronilla | 31,09 % | 31,42 % | 31,39 % | 31,42 % |
| Nivel del bajo desde la coronilla | 51,96 % | 51,96 % | 52,52 % | 51,96 % |

Las cifras representan porcentajes de altura. El nivel del bajo usa el comienzo del hueco persistente entre las piernas. La manga oculta parte del cinturón de lado, por lo que solo se evalúa su anchura en frente y espalda. En [la geometría en pose de referencia](patron.json), el fondo del cinturón mide 169,9 mm, el de la esclavina 221,2 mm y el de la falda 354,3 mm. El dibujo da dos anchuras de cinturón distintas al mirar de frente y de espaldas. Una misma forma vista en proyección ortográfica produce el mismo ancho si queda igualmente expuesta. Esta diferencia acota la fidelidad posible.

El [segundo cuerpo](../modelo/lirio.png) usa el mismo uniforme y un ajuste distinto. La [receta humana](../modelo/Humano.params.json) y la [receta de control anime](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/examples/anime/aster.params.json) conservan el cuerpo estándar y el vestuario de catálogo.

## 3. Forro, galones y pliegues

Los dos galones dorados y la vuelta de la tela pertenecen a los mismos cuadriláteros que las 22 tablas. La enagua sigue la envolvente interior de los pliegues y su frunce avanza hacia dentro. Las [filas de costura](../src/costuras.json) identifican ambos galones, el retorno del bajo y la fijación de la enagua en el archivo de pintura.

**Antes de vestir.** Se contrastan todos los triángulos del paño 82 y el forro 105 con las dos diagonales de cada cuadrilátero. Las cuatro combinaciones dan cero intersecciones, también en la fila de fijación. Una cara de prueba que atraviesa el paño comprueba el detector. La menor distancia de los vértices del forro a la superficie exterior es de 6,651 mm. Véanse [la prueba](costuras.py) y [sus resultados](costuras.json).

**Después de vestir.** Los cinco cortes horizontales mantienen la separación en reposo y en la clave 10 de Idle. La verificación en movimiento incluye las claves de Idle, Walk, Run y Wave, el final fraccionario de Walk, muestras intermedias y la pose de comparación. Para cada instante se miden los 2.376 vértices del forro y se comprueban las intersecciones de triángulos entre las capas, las medias y los guantes.

| Cuerpo y reproducción | Poses | Mínimo del forro al paño | Mínimo radial con signo | Poses con cruces¹ |
| --- | ---: | ---: | ---: | ---: |
| [Atelier · GLB](../comprobaciones/capas.json) | 219 | 3,456 mm | +8,696 mm | 0 |
| Atelier · Ara | 219 | 2,753 mm | +8,699 mm | 0 |
| [Lirio · GLB](../comprobaciones/lirio/capas.json) | 219 | 3,152 mm | +8,914 mm | 0 |
| Lirio · Ara | 219 | 2,691 mm | +8,918 mm | 0 |

¹ Las cinco parejas verificadas son tela con forro, tela con medias, forro con medias, tela con guante y forro con guante. El radio compara las dos superficies en una misma dirección desde el interior. Un valor positivo sitúa el forro más adentro. La distancia mínima de vértice a cara y la diferencia radial responden a preguntas distintas. Solo se afirman resultados en las posturas y parejas evaluadas.

## 4. Manga, hombro y volumen

En la pose de saludo a 0,60 s, la banda del codo de Atelier conservaba el 74,32 % del volumen de enlace con el ajuste automático. Con cuatro articulaciones auxiliares, dos de hombro y dos de codo, conserva el 93,59 %. En Lirio pasa de 74,58 % a 94,21 %. La medida cierra temporalmente la banda de la manga con dos tapas. El [ensayo de deformación](manga.json) compara también el método de [cuaterniones duales](https://users.cs.utah.edu/~ladislav/dq/) y una expansión radial simple. La expansión eleva el volumen hasta el 111,21 % en esa misma pose y ensancha el pliegue del codo.

La [prueba bilateral](MANGAS.md) añade un gesto de estrés con los dos brazos en alto a una copia. La versión distribuida conserva sus cinco acciones. Se lanzan 252.784 rayos por cuerpo. Los controles detectan piel por delante de la ropa en 3.721 y 5.492 rayos. El ajuste final da cero en ambos cuerpos y no hay rayos sin cobertura textil. La máscara adicional de 446 puntos se limita al brazo superior y la costura contigua. La [prueba de la capa](capa.json) contrasta cinco parejas de superficies en 205 poses por cuerpo, sin cruces detectados.

El guante que tocaba el borde de la falda en la imagen de tres cuartos era un caso de superposición en cámara. Tras abrir la muñeca de la pose de estudio, la distancia mínima muestreada de la mano a la falda es de 41,15 mm en Atelier y 41,86 mm en Lirio. El giro deja los cuatro clips de movimiento intactos.

## 5. Motor y física durante la carrera

**La falda sigue a los huesos.** Si dos puntos vecinos pasan a depender de muslos opuestos, al adelantar una pierna cada mitad sube por separado. En [el control de Blender](../comprobaciones/carrera-antes.png) se reproduce el escalón. Para [la toma corregida](../comprobaciones/carrera-despues.png) se conserva el archivo completo y se sustituyen solo los índices y pesos de influencia de los vértices del vestido. [La comparación de binarios](../src/pareja.mjs) comprueba esa condición antes de medir.

| Cuerpo | Carrera | Estiramiento de arista, control → actual | Desnivel extra, control → actual |
| --- | ---: | ---: | ---: |
| Atelier | 0,40 s | 33,425× → 1,656× | 133,23 → 11,36 mm |
| Atelier | 0,70 s | 26,171× → 1,579× | 116,40 → 10,98 mm |
| Lirio | 0,40 s | 42,119× → 1,646× | 136,65 → 11,31 mm |
| Lirio | 0,70 s | 31,466× → 1,588× | 116,24 → 10,76 mm |

El estiramiento máximo divide la longitud animada de cada arista por su longitud en reposo y conserva el peor cociente. Se midieron 34.890 aristas en Atelier. Un valor de 1 mantiene la longitud. El desnivel es la variación vertical adicional entre vecinos. En Blender se detectaron cruces en 57 de las 203 poses de cada control y en ninguna de las 203 poses de cada versión corregida.

**El GLB lleva movimiento secundario.** El vestido declara `flared` y `swingHem`. El [anillo de 16 articulaciones](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/src/core/garments/hem-rig.ts) distribuye la elevación alrededor de la pelvis. El [cálculo de la respuesta](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/src/core/anim/hem-motion.ts) conecta vecinos con resortes y amortiguación. Reconstruye 20 pasos anteriores a unos 60 Hz a partir del tiempo del clip. Al cambiar el sentido de reproducción, saltar a un instante o pausar, [las posiciones vuelven a coincidir](trayectoria.json). Las rotaciones se hornean como [animaciones](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#animation) y se reproducen con el [esqueleto de glTF](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#skins).

**Ara aporta una corrección opcional.** [SkirtLegs](https://github.com/nglmercer/3d-gen/blob/feat/anime-style/src/three/skirt-legs.ts) aproxima las piernas mediante cápsulas. Aplicar toda esa corrección sobre la falda que ya comparten los muslos comprimía varias capas. En Atelier se detectan 806 pares de triángulos de tela y forro que se cortan a 0,40 s y 122 a 0,70 s al forzar esa configuración de diagnóstico. Al mezclar el resultado a partes iguales con la deformación del esqueleto, las dos capas vuelven a quedar separadas. La regla se activa para el bajo compartido. El ajuste del visor sigue fuera del GLB. Las [pruebas de reproducción](../players/README.md) separan lo que hace cada reproductor.

Un clip nuevo creado fuera de Ara necesita curvas para las articulaciones adicionales. Si el motor de destino solo anima las piernas, esas pistas quedan sin movimiento. El vestido carece de simulación continua de tela, viento y autocolisión general. No se ha validado cualquier postura arbitraria ni un rig al que se hayan quitado huesos.

## 6. Acabado de la tela y el rostro

El [atlas del uniforme](materiales.json) tiene 2.048 × 2.048 píxeles. Las dos piezas de la capa, las dos mangas y la falda utilizan coordenadas espaciales. La falda tiene 25.978 puntos de textura distintos y 50.996 triángulos, sin triángulos de área UV nula. El dorado y los adornos pequeños aún pueden compartir muestras de paleta. Un trazo sobre una celda compartida puede modificar varios adornos del mismo color.

La [prueba de pintura](marcas.md) usa una copia del archivo. Un punto turquesa se coloca bajo la hebilla y uno frambuesa en la manga. En los [resultados de Three.js](marcas-three.png) y [de Blender](marcas-blender.png) no se detectan cambios superiores a 12 niveles sRGB fuera de las áreas previstas. La diferencia mediana de color del vestido entre reproductores es de un nivel de 255. El percentil 95 es de dos niveles en las zonas de tono uniforme y de 22 en el interior completo, donde las costuras, solapes y filtros de textura producen las mayores diferencias.

La piel, la cara, el pelo, los zapatos y el vestido emplean [KHR_materials_unlit](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_unlit/README.md#definition) en 347.570 de 354.966 triángulos. Al apagar las luces del ensayo, el vestido y sus brillos conservan el color en ambos motores. Los guantes sí responden a la iluminación. Un reproductor que ignore la extensión puede volver a iluminar el color base y alterar el acabado. Para editarlo, evita añadir una segunda iluminación especular sobre los brillos pintados.

El [retrato de cuatro vistas](../modelo/rostro.png) permite comprobar el flequillo, el perfil y el pendiente. La ilustración original usa mechones más finos, un gradiente distinto en los ojos y otro trazo en el contorno de la mandíbula. La forma del ojo lejano y el cruce de los mechones cambian con la cámara. Una cifra global de silueta no captura estos detalles.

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

Prepara las dependencias y los recursos de Ara como indica la [guía de instalación](../README.md). Ejecuta estas órdenes en una copia de trabajo de la rama `demo/aster`, desde la raíz del repositorio. La reconstrucción sustituye los archivos generados. Guarda antes tus propias modificaciones.

```sh
D=examples/atelier
bash "$D/src/rebuild.sh" --from-source --blend --check
bash "$D/src/check.sh"
bash "$D/src/falda.sh"
bash "$D/src/renderizar.sh"
node "$D/diagnostico/medir.mjs"
bash "$D/src/angulos.sh"
```

La primera orden coteja los archivos exportados con los informes de esta entrega. Si has modificado la prenda, omite `--check` y vuelve a generar los informes. El estudio de ángulos usa la versión anterior del repositorio como control y necesita su historial de Git.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
python3 "$D/diagnostico/patron.py"
python3 "$D/diagnostico/manga.py"
for test in costuras capa; do
  blender -b --factory-startup --offline-mode --disable-autoexec --python-exit-code 1 --python "$D/diagnostico/$test.py"
done
for test in paquete.mjs materiales.mjs trayectoria.mjs controles.mts marcas.mjs; do
  node --import tsx "$D/diagnostico/$test"
done
node "$D/visor/validar.mjs" "$D"/modelo/{Atelier,Lirio}.glb "$D"/comprobaciones/Control*.glb
node "$D/diagnostico/informe.mjs"
node "$D/diagnostico/probar.mjs"
```

Para completar el ensayo bilateral usa [MANGAS.md](MANGAS.md). Los informes de ambos cuerpos deben corresponder a los GLB sin modificar. Por último, `node examples/atelier/src/resumen.mjs --check` contrasta las huellas de los archivos y las mediciones. Las comparaciones entre reproductores se repiten con las [instrucciones de la prueba](../players/README.md). Los paneles, las ventanas de búsqueda y los límites numéricos pertenecen a esta versión de Camelia.
