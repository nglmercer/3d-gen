# Aster · Ojos, sonrisa y camelia

[Ver las marcas](Rasgos.html) · [Mediciones](rasgos.json) · [Silueta completa](Comparar.html)

El [dibujo del rostro](../referencias/Rostro.png) y el [retrato de la malla](../modelo/rostro.png) permiten juzgar el detalle. El selector **Figura completa** repite la prueba en las cabezas de la [hoja de personaje](../referencias/Aster.png) y el [modelo de cuerpo entero](../modelo/cuatro-vistas.png). Activa y desactiva **Marcas** para comprobar qué ha identificado cada muestra. El panel funciona en un navegador moderno sin servidor y abre los cuatro PNG originales.

## El retrato de P36

En **Soft + Windswept**, el [ajuste de la coronilla y la nuca](coronilla.json) desplazó 18.858 vértices del pelo de Atelier. La [camelia](../../../src/core/looks/anime/ornament.ts) conserva su geometría, pero se ve más estrecha de espaldas. El ancho rojo visible pasa del 15,58 % de la altura de la cabeza en P30 al 13,07 % en P36 y se aleja del 14,70 % del dibujo. A tres cuartos la flor sigue siendo demasiado ancha. El [perfil](Rasgos.html) conserva un saliente del flequillo muy próximo al del dibujo.

La tabla compara el dibujo (`c82334e4105c`) con el retrato de P36 (`5a850de0fda0`). H va de coronilla a mentón. Las diferencias expresan modelo menos dibujo en puntos porcentuales de H y se calculan antes de redondear a dos decimales. El intervalo indica qué ocurre al variar los umbrales y la altura de referencia.

| Rasgo | Dibujo, % H | P36, % H | Diferencia | Intervalo |
| --- | ---: | ---: | ---: | ---: |
| Separación frontal de los iris | 31,04 | 30,75 | −0,29 | −0,94 a +0,40 |
| Ancho frontal de la flor roja | 25,06 | 22,86 | −2,20 | −2,91 a −1,49 |
| Desnivel de los iris a tres cuartos | −4,67 | −0,09 | +4,58 | +4,48 a +4,63 |
| Ancho de la flor a tres cuartos | 31,50 | 34,67 | +3,17 | +0,74 a +4,08 |
| Saliente del flequillo de perfil | 11,33 | 11,56 | +0,23 | −0,48 a +1,17 |
| Distancia horizontal de nariz a iris de perfil | 16,92 | 13,72 | −3,21 | −3,55 a −2,88 |
| Ancho de boca de perfil | 6,02 | 5,53 | −0,50 | −0,61 a −0,13 |
| Ancho de la flor de perfil | 34,22 | 32,66 | −1,55 | −3,92 a −0,42 |
| Ancho de la flor por detrás | 14,70 | 13,07 | −1,63 | −1,91 a −1,36 |
| Distancia de la gota al eje por detrás | 49,51 | 43,44 | −6,08 | −7,00 a −5,16 |

### Qué revisar en cada ángulo

- **Frente.** La separación de los iris admite diferencias de ambos signos. La mediana sRGB del iris próximo a la flor es (47, 102, 128) en el dibujo y (48, 105, 132) en P36, con ΔE76 de 1,33. El contraste de la coronilla sube de 29,83 L\* en P30 a 30,37 L\* en P36. En el dibujo llega a 43,39 L\*.
- **Tres cuartos.** El iris junto a la flor queda más alto en el dibujo. En la malla los dos iris están casi al mismo nivel. El azul da ΔE76 de 5,61. El exceso de ancho de la flor se mantiene al variar los umbrales.
- **Perfil.** La diferencia en el saliente del flequillo cambia de signo al variar los umbrales y H. El iris queda más cerca de la nariz y el trazo entre nariz y boca es más tenue en P36, con 31,08 frente a 48,36 L\*. El azul del iris da ΔE76 de 5,61.
- **Espalda.** La gota aún queda demasiado cerca del eje. En el dibujo, su distancia horizontal al eje pasa del 40,33 % de H de frente al 49,51 % por detrás. En la malla pasa del 43,08 % al 43,44 %. Desplazar la cadena hacia fuera en una malla rígida la aleja del eje en ambas vistas ortográficas. Por detrás, el ΔE76 de la gota se mantiene en 4,77. El de los pétalos empeora de 12,77 en P30 a 16,01 en P36. El contraste de la coronilla desde este ángulo es mayor en la malla, 39,17 frente a 28,50 L\*.

La separación horizontal entre el iris y los estambres supera la del dibujo en 3,73 puntos de H de frente y en 3,83 a tres cuartos. De perfil queda 3,54 puntos por debajo. El error RMS de estas tres vistas es **3,71 puntos de H**.

**Figura completa.** Al cambiar a la otra pareja de imágenes de P36 (`098ce680f74a` para el modelo), H de perfil pasa de 415 a 127 píxeles en el dibujo y de 398 a 152 en el modelo. El saliente mide 8,66 % y 11,84 % de H respectivamente. La diferencia de color del iris de perfil sube a 10,33 ΔE76. El ancho visible de la flor queda 6,31 puntos de H por debajo del dibujo de frente y 2,35 por detrás. Las dos escalas usan imágenes y muestras distintas. Conviene comprobar el contorno y los colores en ambas.

## La camelia de P28 a P30

El [corte de pelo](../../../src/core/looks/anime/cuts.ts) de P28 adelantó el flequillo y curvó hacia la nuca las puntas del lado de la flor para **Soft + Windswept**. El saliente pasó del 2,76 % de H en la prueba anterior al 11,56 % en P28. P30 conserva ese valor y ajusta el giro y la sombra de los pétalos, los estambres y la caída de las cadenas.

| Medida del retrato | Dibujo | P28 (`26cff4d7fdc9`) | P30 (`93e1a3f5239e`) |
| --- | ---: | ---: | ---: |
| Ancho rojo de frente, % H | 25,06 | 20,35 | 22,86 |
| Ancho rojo a tres cuartos, % H | 31,50 | 34,42 | 34,67 |
| Ancho rojo de perfil, % H | 34,22 | 33,92 | 32,66 |
| Ancho rojo por detrás, % H | 14,70 | 13,32 | 15,58 |
| Distancia de la gota al eje por detrás, % H | 49,51 | 42,73 | 43,43 |
| Pétalos por detrás, ΔE76 | 0 | 14,97 | 12,77 |
| Gota por detrás, ΔE76 | 0 | 4,21 | 4,77 |
| Error horizontal iris–centro de la flor, RMS en puntos de H | 0 | 3,40 | 3,71 |

El déficit de ancho frontal baja de 4,71 a 2,20 puntos de H. Por detrás mejora el rojo, aunque aumenta la diferencia de color de la gota. La posición de los estambres y el ancho de perfil se alejan de la referencia.

## Historial del primer refinamiento

Con el retrato de `b8ca766`, la separación frontal de los iris ya estaba a 0,21 puntos de la referencia. La mayor diferencia estaba en el azul. De perfil se perdían la sonrisa y la línea entre nariz y labio. El refinamiento de **Soft** afecta al iris, la curvatura de la boca y el contorno de la nariz con cualquier peinado. La posición de la camelia se ajustó para **Soft + Windswept**. Classic conserva sus rasgos.

| Retrato | Dibujo | Antes | Prueba del refinamiento |
| --- | ---: | ---: | ---: |
| Azul del iris, ΔE76 de frente | 0 | 20,12 | 1,32 |
| Azul del iris, ΔE76 a tres cuartos | 0 | 21,88 | 5,66 |
| Azul del iris, ΔE76 de perfil | 0 | 13,08 | 6,38 |
| Ancho de boca de frente, % H | 13,74 | 13,07 | 13,07 |
| Ancho de boca de perfil, % H | 6,02 | 2,76 | 5,53 |
| Contraste del perfil, L* | 48,36 | 1,06 | 31,08 |
| Error horizontal iris–centro de la flor, RMS en puntos de H | 0 | 6,14 | 3,40 |
| Ancho rojo de la flor de perfil, % H | 34,22 | 29,65 | 33,92 |

Datos de la prueba de retrato. Los primeros doce caracteres SHA-256 de los PNG son `c82334e4105c` (dibujo), `a571488bb157` (antes) y `b717c641f290` (prueba). El [panel](Rasgos.html) usa las imágenes de la entrega actual. Los filtros de escala, el encuadre y el muestreo del render pueden alterar ligeramente los resultados.

En aquella prueba, el contraste frontal entre mechas era 25,80 L\*. Desde atrás mejoró el color de la gota (ΔE76 de 27,86 a 4,68) y empeoró el rojo visible de los pétalos (de 7,07 a 15,88). Conviene comprobar esos dos colores juntos al cambiar el giro de la flor.

## Repetir la medición

Desde la raíz, con las dependencias del proyecto instaladas, el primer comando actualiza `Rasgos.html` y `rasgos.json`. Los otros dos solo leen los PNG y comprueban o resumen los datos.

```sh
node examples/atelier/diagnostico/rasgos.mjs
node examples/atelier/diagnostico/rasgos.mjs --check
node examples/atelier/diagnostico/rasgos.mjs --resumen
```

Para medir otra copia, añade la ruta de su carpeta `examples/atelier` tras `--resumen`. Necesita los cuatro PNG con los encuadres originales. Se puede reproducir la columna **Antes** desde la revisión indicada, si está en el historial local.

```sh
anterior=$(mktemp -d)
git archive b8ca766 examples/atelier/referencias/Rostro.png examples/atelier/referencias/Aster.png examples/atelier/modelo/rostro.png examples/atelier/modelo/cuatro-vistas.png | tar -x -C "$anterior"
node examples/atelier/diagnostico/rasgos.mjs --resumen "$anterior/examples/atelier"
```

La [prueba geométrica](../../../scripts/anime-portrait-check.ts) es independiente de los PNG y se ejecuta con `node --import tsx scripts/anime-portrait-check.ts`. Compara la malla, los objetivos de expresión y la región facial del atlas Soft en los tres cortes. También comprueba si las aristas de los pétalos de la camelia atraviesan los triángulos del cabello o el rostro en reposo, y viceversa. Cubre los tres niveles efectivos de detalle. Excluye el anclaje, los estambres y las cadenas. Un resultado de cero cruces no mide holgura ni descarta solapamientos coplanares.

## Cómo se mide

- **Escala.** H es la distancia de coronilla a mentón en cada panel. Detrás se reutiliza la altura frontal. Las cuatro vistas de la malla corresponden a 0°, 37°, 90° y 180°. El dibujo ofrece aproximaciones de esos ángulos. X crece a la derecha e Y hacia abajo.
- **Gota.** Su distancia horizontal al eje en porcentaje de H se obtiene con `100 × abs(points.gota.x − axis) / H`. De frente se calcula con las coordenadas de la muestra. Por detrás aparece también como `metrics.gotaEje`.
- **Muestras.** Las ventanas en [rasgos.mjs](rasgos.mjs) se calibraron a mano. El programa localiza dentro de ellas los colores del iris próximo a la flor, el segundo iris visible, los estambres dorados, la gota y los pétalos. Los centros son medias de coordenadas de los píxeles seleccionados. El iris se mide sobre la región azul visible. Los anchos van del percentil 0,5 al 99,5 de X, incluidos ambos extremos. La boca usa el punto medio de esos extremos. En el perfil la búsqueda empieza en el borde inferior del labio para excluir la diagonal rojiza de la mejilla. La punta de la nariz y el flequillo se detectan por sus bordes de color.
- **Máscaras de color.** En canales RGB de 8 bits, el iris requiere `min(G,B) − R > 11`, `B − G < 54` y `G > 42`. El flequillo exige dos píxeles contiguos con `B − G > 6`, `B − R > −14` y `G < 226`, entre el 45 % y el 68 % de H. Son filtros locales. El [contorno de cuerpo entero](LIMITES.md#1-silueta-en-cuatro-vistas) usa la diferencia de cada píxel con el fondo.
- **Color.** Se toma la mediana de cada canal sRGB, se convierte a CIELAB con blanco D65 y se calcula la distancia euclídea ΔE76. La luz se mide también por píxel en L\*. Para el pelo se compara la distancia entre los percentiles 10 y 90 de la coronilla. Para el perfil se mide por fila la luz interior de la piel menos la del trazo más oscuro del borde entre nariz y boca y se usa la mediana de esas diferencias.
- **Sensibilidad.** La columna de variación recalcula la diferencia modelo menos dibujo con tres umbrales de color y al variar H en ±4 px en los retratos y ±2 px en las figuras. Describe la sensibilidad de la medida a esos cambios. No incluye la incertidumbre de la colocación manual, de la perspectiva ni de las oclusiones. Un solo píxel en las figuras puede cambiar mucho un ancho pequeño.
- **Proyección.** `projectionTests.rmsBefore` resume la raíz del error cuadrático medio de la distancia horizontal entre el iris y el centro dorado para las tres vistas que muestran ojos. `rmsAfter` simula la mejor traslación ortográfica en mínimos cuadrados suponiendo que el desplazamiento a 37° es el frontal por cos(37°) más el lateral por sen(37°). Es un cálculo hipotético. Para comparar dos modelos se usa `rmsBefore` de cada uno.

Estas medidas describen rasgos concretos. Ninguna representa un porcentaje global de parecido. Si cambia la pose, el color, la cámara o la composición de las láminas, hay que recalibrar las ventanas y revisar cada marca.
