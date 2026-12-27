# Pliegues de Camelia

La variante C conserva las 22 tablas de la falda y su pintura. Resuelve dos problemas distintos. En el molde, las columnas de una tabla volvían sobre las de la anterior. Al vestir el modelo, dos puntos vecinos del dobladillo podían tomar referencias de muslos diferentes y volver a cruzarse.

## Del molde al paquete

1. En [vestuario.py](../src/vestuario.py), `PLEAT` conserva la posición del pincel, la profundidad y la luz. `FOLD` recorre cada tabla en orden creciente. `fold_angle` interpola el giro entre dos valles compartidos, incluido el cierre de la tabla 22 con la primera. El panel 82 conserva 418 columnas y 62 filas. El 105 mantiene 198 columnas y 12 filas, con una vuelta más corta que se recoge hacia dentro. Los dos galones siguen las caras del paño exterior.
2. En [vestido_ara.py](../src/vestido_ara.py) el paño de la luna y sus adornos reciben holgura radial sobre las tablas. El relieve cambia con la altura y se aplica al conjunto después del entalle. Así las puntadas, las estrellas y los cantos siguen a la seda.
3. Al crear el paquete, [pliegues.mts](../src/pliegues.mts) busca 16 anclas por nivel en la malla auxiliar de la plantilla femenina de Ara. Los niveles están a 1015, 968, 921 y 870 mm del suelo. Cada punto de los paneles 82 a 132 usa tres anclas de la misma retícula, con pesos baricéntricos. Por debajo del último nivel la referencia queda en la cadera. Al recalcular el desplazamiento se conserva el relieve cosido. En el montaje final del bordado, los paneles 116 a 132 avanzan gradualmente hasta 3,528 mm en X y Z entre los 904 y 938 mm de altura.
4. La adaptación de talla queda guardada en los campos de Ara `refs`, `weights` y `offsets`. El movimiento posterior depende de las opciones `flared` y `swingHem` de la prenda y del rig elegido. En el GLB se reproducen los pesos y las claves de animación habituales.

## Cordón y faldones en P36

Los dos ensayos leen los GLB de Atelier (`1e92c631c9b0`) y Lirio (`2966bf128659`) sin aplicar la corrección del visor. Desde P30, [solo cambió el pelo de Atelier](coronilla.json). El uniforme y las mediciones de los pliegues se mantienen.

Cada ensayo recorre 204 poses por cuerpo. A una muestra de Reference se suman 97 claves de Idle, 34 de Walk, 23 de Run y 49 de Wave. Se incluye la última clave fraccionaria de Walk.

En el [ensayo del cordón](cordon.py), el paño exterior (82) y la enagua (105) registraron cero cruces entre sí y cero autocruces. Tampoco se detectaron cruces del bordado (116–132) ni de los extremos libres del cordón (146–155) con ninguno de estos tejidos. La cinta de anclaje (145) sí atraviesa el paño en la cintura. La tabla muestra el intervalo de pares de triángulos que se cruzan allí por pose.

| Cuerpo | Anclaje 145 contra paño 82 | Cruces de faldones fuera de la sujeción | Distancia en la costura 116–111 |
| --- | ---: | ---: | ---: |
| Atelier | [89–91 pares](cordon-Atelier.json) | 0 | [0,449–1,399 mm](faldones-Atelier.json) |
| Lirio | [85–87 pares](cordon-Lirio.json) | 0 | [0,341–1,324 mm](faldones-Lirio.json) |

El [ensayo de faldones](faldones.py) registra en `sujecion` los cruces de las piezas 106–115 con las dos primeras filas del paño 82 bajo el cinturón. El campo `pares` recoge los demás cruces entre los tres grupos ensayados (falda con forro y bordado, faldones, mangas con guantes). Quedó vacío en todas las muestras. Los cruces de la sujeción siguen visibles en cada informe.

Para medir la costura se busca, desde cada uno de los 25 vértices superiores del bordado 116, el punto más cercano en las caras del faldón 111. La distancia máxima aparece en el fotograma 19 de Run para Atelier y en el 18 para Lirio. Los 2 mm de tolerancia se aplican al ajuste de ese borde. El ensayo no estima el grosor de la tela.

## Qué cambia con la inercia

El [ensayo de inercia](inercia.py) conserva el cuerpo, la malla, los pesos y los tiempos de las claves. Solo cambia las rotaciones de las 16 articulaciones del bajo. Compara las pistas del GLB con dos controles. El **apoyo instantáneo** sigue a los muslos sin acumular la respuesta del muelle. El **bajo fijo** conserva el giro de enlace respecto a la pelvis.

| Cuerpo | Clip | Retardo mediano | Desplazamiento máximo frente al apoyo instantáneo | Pares con las medias al fijar el bajo |
| --- | --- | ---: | ---: | ---: |
| [Atelier](inercia-Atelier.json) | Walk | 38,76 ms | 21,48 mm | 663 / 1.169 |
| Atelier | Run | 39,82 ms | 21,55 mm | 986 / 563 |
| [Lirio](inercia-Lirio.json) | Walk | 38,68 ms | 21,87 mm | 579 / 944 |
| Lirio | Run | 39,82 ms | 21,75 mm | 950 / 550 |

Para medir el retardo se toma el punto medio entre la apertura mínima y la máxima del control instantáneo. Tras el máximo de apoyo, se interpola el instante en que cada variante vuelve a ese nivel. La tabla recoge la mediana de las diferencias de tiempo entre el GLB y el control instantáneo en los 16 sectores.

Para medir el desplazamiento se comparan los vértices de las aristas de más de 1 mm cuyos dos extremos están en los últimos 117 mm del paño en reposo. En Run, la mayor diferencia aparece a los 0,133 s en ambos cuerpos.

La última columna cuenta cruces entre **todo el paño exterior** y las medias, en los fotogramas 9 y 24 de Walk y 12 y 21 de Run (0,40 y 0,70 s), en ese orden. Tanto el GLB original como el control instantáneo registraron cero pares en esas cuatro poses. El apoyo de los muslos bastó en esas muestras. La diferencia que sí se observa al añadir inercia es el retardo en el retorno.

Estos ensayos cuentan cruces estrictos entre triángulos. Quedan fuera las tangencias, las caras coplanares y los instantes entre las poses examinadas. El recuento de pares tampoco indica cuánta superficie se ve atravesada desde una cámara.

## Regenerar y comprobar

Desde la raíz del repositorio, sigue la [preparación del ejemplo](REPRODUCIR.md). Guarda tus cambios manuales antes de reconstruir. El script `rebuild.sh` sustituye los patrones, el atlas, el paquete, los dos GLB, sus controles de pesos y el visor. Si ya tienes los cuatro GLB de la misma versión, puedes omitir ese paso.

```bash
D=examples/atelier
bash "$D/src/rebuild.sh" --from-source
bash "$D/diagnostico/mediciones.sh" --superficies
```

La opción `--superficies` regenera los seis informes y [contrasta los controles de inercia](comprobar-inercia.mjs) con las curvas del visor. Al añadir `--rapido`, se sondean cuatro poses del cordón y seis de los faldones por cuerpo, se omite la inercia y los resultados parciales quedan en `out/sondeo.*`.

Para localizar las filas y alturas de los cruces del cordón en las cuatro poses del sondeo, usa Python 3 con NumPy.

```bash
for body in Atelier Lirio; do
  python3 -B "$D/diagnostico/cordon.py" "$D/modelo/$body.glb" --auto --zonas
done
```

Los niveles, el sentido del bordado y los grupos UV son propios de este patrón y de su molde. Si alargas la falda o cambias el orden de las piezas, revisa esas referencias y vuelve a construir el paquete. Para cambiar solo el color, sigue la [guía de pintura](PINTURA.md).
