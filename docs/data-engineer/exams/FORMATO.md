# Formato de los exámenes

Un archivo por examen: `exam-01.json` ... `exam-17.json`, más `index.json`.
Los exámenes se mantienen tal cual en el banco (1 a 17), sin mezclar preguntas, con su orden y numeración.

## index.json
```json
[{"id":1,"title":"Examen 1","file":"exam-01.json","count":50}]
```

## exam-NN.json
```json
{
  "id": 1,
  "title": "Examen 1",
  "source": "url de la página",
  "questions": [
    {
      "n": 1,
      "text": "enunciado",
      "options": [{"key":"A","text":"..."},{"key":"B","text":"..."}],
      "correct": ["B"],
      "multi": false,
      "nota": {"agrees": true, "answer": ["B"], "note": "nota breve en español"},
      "topic": "BigQuery",
      "sub": "bq-particion-clustering"
    }
  ]
}
```

- `correct`: respuesta(s) del banco, siempre lista. `multi: true` si hay varias.
- `nota.answer`: la respuesta que la explicación considera correcta. Si difiere del banco, `agrees: false` y la nota explica por qué.
- `topic` (opcional): BigQuery, Dataflow, Pub/Sub, Bigtable, Dataproc, Composer, IAM/Seguridad, ML, Storage, Spanner/Cloud SQL, etc.

## Subtemas (`sub`)

Cada pregunta lleva además `sub`, un subtema interno que no se muestra en la app. El Repaso lo usa para elegir las preguntas: calcula la necesidad de cada subtema (su proporción de fallos, donde las respuestas del repaso pesan el doble) y reparte la tanda de 10 entre los subtemas que más necesitas. Las preguntas nuevas de `repaso-extra.json` también llevan `sub`.

Al añadir preguntas, usa uno de estos subtemas del dominio de la pregunta:

- BigQuery: `bq-sql`, `bq-particion-clustering`, `bq-carga-streaming`, `bq-slots-coste`, `bq-acceso`, `bq-dr-time-travel`, `bq-vistas-bi`, `bq-bqml`
- Dataflow: `df-transformaciones`, `df-arquitectura-io`, `df-ventanas-tiempo`, `df-rendimiento-escalado`, `df-actualizar-operar`, `df-red-permisos`
- ML: `ml-metricas-evaluacion`, `ml-sobreajuste-regularizacion`, `ml-apis-preentrenadas`, `ml-infra-serving`, `ml-features`, `ml-automl-custom`, `ml-tipos-modelo`, `ml-bqml`
- IAM/Seguridad: `sec-roles-iam`, `sec-cifrado-claves`, `sec-cuentas-servicio`, `sec-auditoria-cumplimiento`, `sec-dlp-sensibles`, `sec-jerarquia-org`, `sec-red-perimetro`
- Storage: `gcs-transferencia-carga`, `gcs-clases-ciclo-vida`, `gcs-diseno-data-lake`, `gcs-acceso-seguridad`, `gcs-ubicacion-disponibilidad`
- Bigtable: `bt-casos-uso`, `bt-diseno-clave`, `bt-rendimiento-escalado`, `bt-esquema-gc`, `bt-replicacion-perfiles`
- Pub/Sub: `ps-arquitectura`, `ps-kafka`, `ps-entrega-orden-duplicados`, `ps-suscripciones`, `ps-retencion-replay`
- Dataproc: `dp-migracion-hadoop`, `dp-config-seguridad`, `dp-spark`, `dp-clusters-coste`, `dp-almacenamiento`
- Cloud SQL/Spanner: `db-eleccion-relacional`, `db-spanner-global`, `db-ha-replicas-backup`, `db-spanner-esquema`, `db-conexion-seguridad`
- Otras bases de datos: `odb-firestore-modelo`, `odb-firestore-backups`, `odb-eleccion-nosql`, `odb-memorystore`
- Gobierno de datos: `gov-sensibles-acceso`, `gov-catalogo-metadatos`, `gov-dataplex-mesh`, `gov-compartir-datos`, `gov-linaje`
- Calidad y preparación de datos: `cal-dataprep-limpieza`, `cal-validacion`, `cal-verificar-etl`
- Orquestación y ETL: `orq-composer-airflow`, `orq-composer-operar`, `orq-workflows-eventos`, `orq-data-fusion`, `orq-dataform-sql`
- Migración: `mig-transferencia-datos`, `mig-bases-datos-cdc`, `mig-datawarehouse-hadoop`
- Arquitectura y operaciones: `ops-infra-iac`, `ops-monitorizacion-logging`, `ops-modelado-visualizacion`, `ops-disponibilidad-coste`
