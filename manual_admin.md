# Manual de Usuario - Administrador (Fundación Carlos Stohr)

Bienvenido al sistema de calificación de concursos de la Fundación Carlos Stohr.
Como administrador, usted es el encargado de gestionar los concursos, los jueces, las obras participantes y de obtener los resultados finales. Esta aplicación ha sido diseñada específicamente para automatizar la puntuación. Si dos obras empatan exactamente, se marca "Empate" y la Fundación decide.

Este manual le guiará paso a paso en todas las funciones. Tenga en cuenta que **no requiere conocimientos de programación**; todo se maneja a través de la interfaz visual de la web.

## 1. Inicio de Sesión
1. Ingrese a la dirección web de la aplicación proporcionada por el desarrollador.
2. Inicie sesión con sus credenciales usuario: admin y contraseña: [adminpassword123] de administrador.
3. Una vez dentro, visualizará un menú de navegación superior con las siguientes opciones:
   - Panel / Dashboard
   - Obras
   - Jueces
   - Resultados
   - Concursos

## 2. Jueces y Credenciales
El sistema cuenta con un conjunto de jueces preestablecidos.
1. Navegue a la sección **Jueces** si desea consultar la lista de jueces o identificarlos.
2. Las credenciales de acceso para cada juez ya han sido configuradas previamente por el equipo técnico. 
Credenciales de los jueces: 
Usuario: [juez1] Contraseña: [juezpass12026]
Usuario: [juez2] Contraseña: [juezpass22026]
Usuario: [juez3] Contraseña: [juezpass32026]
Usuario: [juez4] Contraseña: [juezpass42026]
Usuario: [juez5] Contraseña: [juezpass52026]
3. **Entregue estas credenciales** al juez correspondiente. El juez utilizará ese usuario y contraseña exclusivamente para entrar a calificar en el sistema.

## 3. Subida y Gestión de Obras (FORMATO ESTRICTO)
Para que un concurso pueda ser evaluado, es obligatorio registrar sus obras. Todas las obras quedarán agrupadas bajo el nombre del Concurso.

1. Vaya a la sección **Obras**.
2. **Opción A: Agregar individualmente (Para pocas obras)**
   - Llene el formulario de la sección "Agregar Obra" con los datos: Título, Autor, Categoría (Infantil, Juvenil, Adulto), el Nombre del Concurso y la Descripción.
   - Haga clic en "Agregar Obra".

3. **Opción B: Importar desde Excel o CSV (Recomendado)**
   Si tiene decenas de obras, puede subir un archivo Excel (`.xlsx`) o CSV.
   - En la sección "Importar desde Excel / CSV", escriba primero el **Nombre del Concurso** a asignar.
   - Haga clic o arrastre su documento en el área marcada.

   **⚠️ FORMATO PERMITIDO PARA EL ARCHIVO EXCEL/CSV:**
   La **fila 1** debe tener los encabezados `#`, `Participante`, `Nombre Obra` y, si la usa, `Descripción`. Las columnas deben seguir estrictamente el siguiente orden (una obra por cada fila):
   * **Columna A (Número / `#`):** Debe incluir el número de participante y la primera letra indicará la Categoría de la obra.
     - Letra **I** para Infantil (Ejemplo: `I-001`, `I102`)
     - Letra **J** para Juvenil (Ejemplo: `J-015`, `J55`)
     - Letra **A** para Adulto (Ejemplo: `A-123`, `A02`)
     *(El sistema detecta automáticamente la categoría leyendo esa primera letra).*
   * **Columna B (Participante):** Nombre del artista o participante (autor).
   * **Columna C (Nombre Obra):** Título de la obra.
   * **Columna D (Descripción - opcional):** Texto descriptivo breve.

   Al cargar el archivo, el sistema revisa los encabezados y marca cada columna en **verde** (correcta), **amarillo** (error de escritura menor, se acepta) o **rojo** (no coincide). Luego muestra una **vista previa**: las obras **no se guardan** hasta pulsar **Confirmar importación**. Si un encabezado está en rojo pero usted sabe que los datos están bien, puede usar **Ignorar advertencias y continuar** (las columnas se leen por posición).


## 4. Resultados y Finalización del Concurso
El sistema calcula las puntuaciones a medida que los jueces califican.
1. Navegue a la sección **Resultados**. Aquí verá el estado de cada juez ("Veredicto enviado", "Calificó todo, falta enviar", "12 de 14 calificadas" o "No ha empezado") y los puntajes.
2. Use el selector **"Mostrar"** (5, 10, 20 o Todos) para ver más obras por categoría. Solo cambia lo que se ve.
3. Si dos obras de la misma categoría tienen exactamente los mismos puntajes, aparece la marca **"Empate"**. El sistema no elige: la Fundación decide y lo anuncia.
4. Cuando todos los jueces hayan enviado su veredicto, pulse **"Finalizar Concurso"**. Si algún juez no ha enviado, la confirmación le dice quién falta: **"Volver"** cancela y **"Finalizar de todas formas"** continúa. El aviso nunca bloquea el cierre.
5. **Importante:** al finalizar, **todos los resultados** (cada obra, con el puntaje y el comentario de cada juez) se guardan en el **Historial**, donde también puede usar el selector "Mostrar". Después se eliminan las obras y los puntajes del concurso, y **no se puede deshacer**. Sin conexión, el cierre falla con un mensaje: revise el Historial antes de intentarlo de nuevo.
6. Los concursos cerrados antes de este cambio solo conservan su Top 5.

## 5. Salir del Sistema
En todo momento, para cuidar la seguridad, puede utilizar el botón **"Salir"** ubicado en el menú superior o lateral de la aplicación.

## 6. Lista para el día del concurso
- Todos los jueces deben iniciar sesión antes del evento, para detectar contraseñas olvidadas.
- Haga una copia de seguridad completa el día anterior y otra justo antes de finalizar. No durante la calificación.
- No recargue Resultados sin necesidad: cada recarga consume lecturas del plan gratuito de Firebase.
- Revise la pestaña "Usage" de la consola de Firebase antes de empezar.
- Tenga hojas de puntaje impresas por si falla internet, Firebase o el sitio.
- Pida a cada juez que toque **"Salir"** al terminar, sobre todo si comparte el teléfono.
