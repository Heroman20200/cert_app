# Formato de los exámenes de AZ-104

Un archivo por examen: `exam-01.json`, `exam-02.json`, ..., más `index.json`.
Los exámenes se mantienen tal cual en el banco (numerados desde 1), sin mezclar preguntas, con su orden y numeración.

**Idioma**: enunciados, opciones, casillas y casos prácticos van en el idioma original del banco (inglés), sin traducir. Solo `nota.note` va en español.

Un examen de ejemplo se puede listar con `"sample": true` y un id fuera de 1..totalExams (por ejemplo 90): sale el primero, fuera de la numeración.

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
  "questions": [ ...preguntas... ]
}
```

## Campos comunes a todas las preguntas
- `n`: número de la pregunta en el banco.
- `text`: enunciado. Los saltos de línea (`\n`) se respetan.
- `type` (opcional): `choice` (por defecto), `hotspot`, `dragdrop` u `order`. Ver abajo.
- `correct`: respuesta del banco, siempre lista.
- `nota`: `{"agrees": true, "answer": [...], "note": "nota breve en español"}`. `answer` usa el mismo formato que `correct`. Si difiere del banco, `agrees: false` y la nota explica por qué.
- `topic` (opcional): uno de los dominios de `temas.json` para que funcione el Repaso: `Identidades y gobierno`, `Almacenamiento`, `Proceso`, `Redes`, `Supervisión y copias de seguridad`. También vale un subtema de la lista `temas` de cada dominio (por ejemplo `RBAC`, `Azure Policy`, `VNet`, `Azure Backup`).
- `images` (opcional): lista de imágenes del enunciado (capturas, tablas, exhibits). URL completa o ruta relativa a `exams/` (por ejemplo `img/e01-q12.png`).
- `case` y `caseTitle` (opcionales): texto de un caso práctico que comparten varias preguntas. Se muestra plegable encima del enunciado.
- `series` (opcional): identificador común de las preguntas de una serie "¿Cumple la solución el objetivo?". Muestra el aviso de serie.

## Tipos de pregunta

### choice: opción única o múltiple (por defecto)
```json
{"n":1,"text":"...","options":[{"key":"A","text":"..."},{"key":"B","text":"..."}],"correct":["B"],"multi":false}
```
`multi: true` si hay varias respuestas correctas.

### Series Sí/No
Son preguntas `choice` normales con dos opciones y el campo `series`:
```json
{"n":5,"series":"vm1-rdp","text":"Scenario...\n\nSolution: ...\n\nDoes this meet the goal?",
 "options":[{"key":"A","text":"Yes"},{"key":"B","text":"No"}],"correct":["B"],"multi":false}
```

### hotspot: una opción en cada casilla
Cada casilla (desplegable o afirmación Sí/No) tiene sus opciones. La respuesta es `"casilla:opción"` por casilla.
```json
{"n":7,"type":"hotspot","text":"...",
 "boxes":[
   {"key":"1","label":"User1 can create a VM in RG1","options":[{"key":"A","text":"Yes"},{"key":"B","text":"No"}]},
   {"key":"2","label":"Redundancy","options":[{"key":"A","text":"LRS"},{"key":"B","text":"ZRS"},{"key":"C","text":"GRS"}]}],
 "correct":["1:B","2:B"]}
```

### dragdrop: colocar valores en huecos
Igual que hotspot, pero todas las casillas comparten la lista `options` (los valores que se arrastran). Una casilla puede llevar su propia lista si hace falta.
```json
{"n":8,"type":"dragdrop","text":"...",
 "options":[{"key":"A","text":"Azure Backup"},{"key":"B","text":"Site Recovery"}],
 "boxes":[{"key":"1","label":"Restaurar un archivo"},{"key":"2","label":"Conmutar a otra región"}],
 "correct":["1:A","2:B"]}
```

### order: poner acciones en orden
`options` son todas las acciones disponibles (incluidas las que sobran) y `correct` es la secuencia correcta, en orden. Cuenta el orden.
```json
{"n":9,"type":"order","text":"¿Qué tres acciones debes realizar en orden?",
 "options":[{"key":"A","text":"..."},{"key":"B","text":"..."},{"key":"C","text":"..."},{"key":"D","text":"..."}],
 "correct":["C","A","D"]}
```

Hotspot, dragdrop y order cuentan como acierto solo si todas las casillas o posiciones son correctas.

## Subtemas (`sub`)

Cada pregunta lleva además `sub`, un subtema interno que no se muestra en la app. El Repaso lo usa para elegir las preguntas: calcula la necesidad de cada subtema (su proporción de fallos, donde las respuestas del repaso pesan el doble) y reparte la tanda de 10 entre los subtemas que más necesitas. Las preguntas nuevas de `repaso-extra.json` también llevan `sub`.

Al añadir preguntas, usa uno de estos subtemas del dominio de la pregunta:

- Identidades y gobierno: `az-id-rbac`, `az-id-mfa-dispositivos-sync`, `az-id-invitados-b2b`, `az-id-roles-directorio`, `az-id-usuarios-grupos`, `az-id-policy-locks-tags`, `az-id-suscripciones-costes`
- Almacenamiento: `az-st-transferencia`, `az-st-claves-sas-identidad`, `az-st-cuentas-redundancia`, `az-st-files-sync`, `az-st-blob-ciclo-vida`, `az-st-red-firewall`, `az-st-cifrado`
- Proceso: `az-vm-crear-mover`, `az-arm-bicep`, `az-app-service`, `az-vm-disponibilidad-vmss`, `az-aks`, `az-acr`, `az-aci-container-apps`, `az-vm-extensiones-config`, `az-vm-discos-cifrado`
- Redes: `az-net-nsg-asg`, `az-net-vnet-subred-ip`, `az-net-vpn-gateway`, `az-net-dns`, `az-net-balanceo`, `az-net-peering`, `az-net-rutas-endpoints`, `az-net-diagnostico`, `az-net-bastion-firewall`
- Supervisión y copias de seguridad: `az-mon-log-analytics`, `az-mon-insights-advisor-nw`, `az-mon-backup-vm`, `az-mon-alertas-acciones`, `az-mon-backup-vaults-asr`
