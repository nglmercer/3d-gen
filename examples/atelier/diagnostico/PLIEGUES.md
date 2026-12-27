# Pliegues de Camelia

La variante C conserva las 22 tablas de la falda y su pintura. Resuelve dos problemas distintos. En el molde, las columnas de una tabla volvían sobre las de la anterior. Al vestir el modelo, dos puntos vecinos del dobladillo podían tomar referencias de muslos diferentes y volver a cruzarse.

## Del molde al paquete

1. En [vestuario.py](../src/vestuario.py), `PLEAT` conserva la posición del pincel, la profundidad y la luz. `FOLD` recorre cada tabla en orden creciente. `fold_angle` interpola el giro entre dos valles compartidos, incluido el cierre de la tabla 22 con la primera. El panel 82 conserva 418 columnas y 62 filas. El 105 mantiene 198 columnas y 12 filas, con una vuelta más corta que se recoge hacia dentro. Los dos galones siguen las caras del paño exterior.
2. En [vestido_ara.py](../src/vestido_ara.py) el paño de la luna y sus adornos reciben holgura radial sobre las tablas. El relieve cambia con la altura y se aplica al conjunto después del entalle. Así las puntadas, las estrellas y los cantos siguen a la seda.
3. Al crear el paquete, [pliegues.mts](../src/pliegues.mts) busca 16 anclas por nivel en la malla auxiliar de la plantilla femenina de Ara. Los niveles están a 1015, 968, 921 y 870 mm del suelo. Cada punto de los paneles 82 a 132 usa tres anclas de la misma retícula, con pesos baricéntricos. Por debajo del último nivel la referencia queda en la cadera. Al recalcular el desplazamiento se conserva el relieve cosido. En el montaje final del bordado, los paneles 116 a 132 avanzan gradualmente hasta 3,528 mm en X y Z entre los 904 y 938 mm de altura.
4. La adaptación de talla queda guardada en los campos de Ara `refs`, `weights` y `offsets`. El movimiento posterior depende de las opciones `flared` y `swingHem` de la prenda y del rig elegido. En el GLB se reproducen los pesos y las claves de animación habituales.

## Regenerar y comprobar

Desde la raíz del repositorio, con las dependencias y los recursos de Ara preparados. Se reemplazan los patrones, las imágenes del atlas, el paquete y los dos GLB del ejemplo. Guarda tus cambios manuales en otra carpeta antes de reconstruir.

```bash
D=examples/atelier
node --import tsx "$D/src/moldes.mts"
blender -b --factory-startup -t 1 --python-exit-code 1 --python "$D/src/patron.py"
node --import tsx "$D/src/ara.mts" --construir
node --import tsx "$D/src/ara.mts" --lirio
```

La orden `--construir` aplica la máscara de la manga y las anclas de la falda directamente sobre la prenda recién ajustada por Ara. Es importante ejecutarla después de modificar el patrón. Para cambiar sólo el color, sigue [PINTURA.md](PINTURA.md).

Con Python 3 y NumPy, este ensayo mide cuatro poses del GLB en cada cuerpo. Añade `--todo` para recorrer las claves de los clips incluidos.

```bash
for body in Atelier Lirio; do
  python3 -B "$D/diagnostico/cordon.py" "$D/modelo/$body.glb" --auto --zonas
done
```

Comprueba que el valor `pares` de cada panel en `autocruces` sea cero. Comprueba también las parejas entre la falda y el paño bordado (116 a 132). El ajuste de los anclajes de cintura se informa aparte. El [ensayo de caída](../src/caida.py) mide la separación entre el exterior y la enagua y los contactos con medias y manos.

Los niveles, el sentido del bordado y los grupos UV son propios de este patrón y de su molde. Una falda más larga o un cambio de orden de las piezas requiere revisar estos supuestos. El ensayo detecta cruces estrictos de triángulos en las poses muestreadas. Las tangencias, los contactos coplanarios y los instantes intermedios quedan fuera de esa medición.
