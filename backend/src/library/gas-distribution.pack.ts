/**
 * First industry pack: gas distribution (draft). Twelve typical roles with their hazards, controls and training,
 * written from general knowledge of the sector. The product owner reviews and completes it before the draft flag is cleared.
 * Codes are stable: the loader inserts what is missing and never overwrites what the platform edited.
 */
export type Hierarchy = 'elimination' | 'substitution' | 'engineering' | 'administrative' | 'ppe';
export type ControlSeed = { h: Hierarchy; text: string; ppe?: string; course?: string };
export type HazardSeed = { code: string; category: string; name: string; description: string; consequences: string; controls: ControlSeed[] };
export type RoleSeed = { code: string; name: string; description: string; hazards: { code: string; p: number; s: number }[] };

export const GAS_DISTRIBUTION = {
  industry: { code: 'gas_distribution', name: 'Distribución de gas' },
  hazards: [
    { code: 'gas_leak_explosion', category: 'fire_explosion', name: 'Fuga de gas, incendio y explosión', description: 'Escape de gas natural en redes, estaciones o instalaciones de clientes.', consequences: 'Quemaduras graves, lesiones por onda expansiva, muerte.', controls: [
      { h: 'engineering', text: 'Detector de gas portátil calibrado antes y durante el trabajo.' },
      { h: 'engineering', text: 'Herramientas antichispa en zonas con posible presencia de gas.' },
      { h: 'administrative', text: 'Procedimiento de aislamiento, venteo y control de fuentes de ignición.', course: 'gases_atmosferas_explosivas' },
      { h: 'ppe', text: 'Ropa ignífuga.', ppe: 'ropa_ignifuga' },
    ] },
    { code: 'trench_collapse', category: 'mechanical', name: 'Derrumbe de zanja', description: 'Excavaciones para tender o reparar cañerías.', consequences: 'Atrapamiento, asfixia, muerte.', controls: [
      { h: 'engineering', text: 'Entibado o talud según el tipo de suelo.' },
      { h: 'administrative', text: 'Inspección de la zanja antes de cada ingreso.', course: 'excavaciones' },
      { h: 'ppe', text: 'Casco de seguridad.', ppe: 'casco' },
    ] },
    { code: 'road_traffic_works', category: 'traffic', name: 'Tránsito en trabajos sobre la vía pública', description: 'Trabajo junto a calzadas con circulación vehicular.', consequences: 'Atropellamiento, politraumatismos.', controls: [
      { h: 'engineering', text: 'Vallado, conos y señalización de obra según normativa.' },
      { h: 'administrative', text: 'Plan de señalización y vigía en tareas nocturnas.', course: 'senalizacion_obras' },
      { h: 'ppe', text: 'Chaleco de alta visibilidad.', ppe: 'chaleco_alta_visibilidad' },
    ] },
    { code: 'buried_utilities', category: 'electrical', name: 'Cables eléctricos y servicios enterrados', description: 'Contacto con cables u otras cañerías durante la excavación.', consequences: 'Electrocución, rotura de servicios, fuga.', controls: [
      { h: 'engineering', text: 'Localizador de cables y planos de interferencias antes de excavar.' },
      { h: 'administrative', text: 'Pedido de interferencias a las empresas de servicios.' },
      { h: 'ppe', text: 'Guantes dieléctricos.', ppe: 'guantes_dielectricos' },
    ] },
    { code: 'manual_handling', category: 'ergonomic', name: 'Manipulación manual de cargas', description: 'Levantamiento y traslado de materiales, equipos y cajas.', consequences: 'Lesiones lumbares y musculoesqueléticas.', controls: [
      { h: 'engineering', text: 'Ayudas mecánicas: carros, aparejos, grúa del vehículo.' },
      { h: 'administrative', text: 'Límite de peso por persona y técnica de levantamiento.', course: 'manipulacion_cargas' },
      { h: 'ppe', text: 'Guantes de protección mecánica.', ppe: 'guantes_mecanicos' },
    ] },
    { code: 'noise_vibration', category: 'physical', name: 'Ruido y vibraciones', description: 'Herramientas neumáticas, maquinaria y estaciones reguladoras.', consequences: 'Hipoacusia, síndrome de vibración mano-brazo.', controls: [
      { h: 'substitution', text: 'Herramientas de menor emisión de ruido y vibración.' },
      { h: 'administrative', text: 'Rotación de tareas y control de tiempos de exposición.' },
      { h: 'ppe', text: 'Protección auditiva.', ppe: 'proteccion_auditiva' },
    ] },
    { code: 'toxic_atmosphere', category: 'chemical', name: 'Atmósfera pobre en oxígeno o tóxica', description: 'Cámaras, pozos y recintos con gas acumulado.', consequences: 'Asfixia, intoxicación, pérdida de conocimiento.', controls: [
      { h: 'engineering', text: 'Medición de oxígeno y gases tóxicos antes del ingreso y de forma continua.' },
      { h: 'administrative', text: 'Permiso de trabajo y vigía externo comunicado por radio.', course: 'espacios_confinados' },
      { h: 'ppe', text: 'Equipo de respiración autónomo o de escape.', ppe: 'equipo_respiratorio' },
    ] },
    { code: 'night_fatigue', category: 'psychosocial', name: 'Trabajo nocturno y fatiga', description: 'Guardias y atención de emergencias fuera de horario.', consequences: 'Errores, accidentes, estrés sostenido.', controls: [
      { h: 'administrative', text: 'Límites de jornada y descanso mínimo entre guardias.' },
      { h: 'administrative', text: 'Trabajo en parejas durante la noche.' },
    ] },
    { code: 'driving_emergency', category: 'traffic', name: 'Conducción bajo presión', description: 'Traslados urgentes a emergencias y recorridos largos.', consequences: 'Choques, vuelcos, lesiones graves.', controls: [
      { h: 'engineering', text: 'Control diario del vehículo y mantenimiento preventivo.' },
      { h: 'administrative', text: 'Capacitación en manejo defensivo y límites de velocidad.', course: 'manejo_defensivo' },
    ] },
    { code: 'public_aggression', category: 'psychosocial', name: 'Agresión de terceros', description: 'Conflictos con vecinos o clientes durante emergencias, lecturas y visitas.', consequences: 'Lesiones, estrés, daño psicológico.', controls: [
      { h: 'administrative', text: 'Protocolo de retiro ante amenaza y aviso a la central.', course: 'manejo_conflictos' },
      { h: 'administrative', text: 'Identificación visible y comunicación previa a la visita.' },
    ] },
    { code: 'high_pressure_release', category: 'mechanical', name: 'Liberación de gas a alta presión', description: 'Intervenciones en estaciones reguladoras y válvulas.', consequences: 'Proyección de partículas, lesiones por impacto, ruido intenso.', controls: [
      { h: 'engineering', text: 'Despresurización y venteo controlado antes de abrir equipos.' },
      { h: 'administrative', text: 'Bloqueo y etiquetado de energías.', course: 'bloqueo_aislamiento' },
      { h: 'ppe', text: 'Protección facial y ocular.', ppe: 'proteccion_facial' },
    ] },
    { code: 'confined_vault', category: 'physical', name: 'Ingreso a cámaras y espacios confinados', description: 'Cámaras subterráneas de válvulas y reguladores.', consequences: 'Atrapamiento, asfixia, dificultad de rescate.', controls: [
      { h: 'engineering', text: 'Ventilación forzada durante la tarea.' },
      { h: 'administrative', text: 'Plan de rescate y personal de guardia en superficie.', course: 'espacios_confinados' },
      { h: 'ppe', text: 'Arnés con línea de rescate.', ppe: 'arnes_rescate' },
    ] },
    { code: 'work_at_height', category: 'mechanical', name: 'Trabajo en altura y escaleras', description: 'Escaleras, plataformas y estructuras.', consequences: 'Caídas, fracturas, muerte.', controls: [
      { h: 'engineering', text: 'Barandas, plataformas y escaleras certificadas.' },
      { h: 'administrative', text: 'Revisión de la escalera antes de cada uso.', course: 'trabajo_en_altura' },
      { h: 'ppe', text: 'Arnés y línea de vida.', ppe: 'arnes_anticaidas' },
    ] },
    { code: 'cathodic_electrical', category: 'electrical', name: 'Equipos eléctricos y protección catódica', description: 'Rectificadores, instrumentos y tableros en estaciones.', consequences: 'Descarga eléctrica, quemaduras.', controls: [
      { h: 'engineering', text: 'Equipos con protección diferencial y puesta a tierra verificada.' },
      { h: 'administrative', text: 'Trabajo sin tensión y verificación de ausencia de tensión.', course: 'seguridad_electrica' },
      { h: 'ppe', text: 'Guantes dieléctricos.', ppe: 'guantes_dielectricos' },
    ] },
    { code: 'co_indoor_leak', category: 'chemical', name: 'Monóxido de carbono y fugas en domicilios', description: 'Instalaciones internas de clientes con mala combustión o ventilación.', consequences: 'Intoxicación, explosión en vivienda.', controls: [
      { h: 'engineering', text: 'Detector personal de CO y de gas.' },
      { h: 'administrative', text: 'Ventilar y verificar antes de intervenir; no encender fuentes de ignición.', course: 'instalaciones_clientes' },
    ] },
    { code: 'dogs_animals', category: 'biological', name: 'Mordeduras de perros y animales', description: 'Ingreso a domicilios y recorridos de lectura.', consequences: 'Heridas, infecciones.', controls: [
      { h: 'administrative', text: 'No ingresar si el animal no está controlado; avisar al cliente.' },
      { h: 'ppe', text: 'Calzado de seguridad.', ppe: 'botines' },
    ] },
    { code: 'lone_work', category: 'psychosocial', name: 'Trabajo en soledad', description: 'Tareas individuales en domicilios o rutas.', consequences: 'Demora en recibir ayuda ante un accidente o agresión.', controls: [
      { h: 'engineering', text: 'Dispositivo o aplicación de aviso con ubicación.' },
      { h: 'administrative', text: 'Registro de inicio y cierre de ruta con la central.' },
    ] },
    { code: 'welding_burns_fumes', category: 'physical', name: 'Quemaduras, humos y radiación de soldadura', description: 'Soldadura y fusión de cañerías.', consequences: 'Quemaduras, daño ocular, enfermedad respiratoria.', controls: [
      { h: 'engineering', text: 'Extracción localizada de humos.' },
      { h: 'administrative', text: 'Permiso de trabajo en caliente.', course: 'trabajo_en_caliente' },
      { h: 'ppe', text: 'Máscara de soldar y guantes de cuero.', ppe: 'mascara_soldar' },
    ] },
    { code: 'hot_work_gas', category: 'fire_explosion', name: 'Trabajo en caliente cerca de gas', description: 'Soldadura o corte en cañerías o cerca de ellas.', consequences: 'Ignición de gas, incendio, explosión.', controls: [
      { h: 'engineering', text: 'Medición de ausencia de gas antes y durante la tarea.' },
      { h: 'administrative', text: 'Permiso de trabajo en caliente con vigía de incendios.', course: 'trabajo_en_caliente' },
      { h: 'ppe', text: 'Ropa ignífuga.', ppe: 'ropa_ignifuga' },
    ] },
    { code: 'machine_rollover', category: 'mechanical', name: 'Vuelco de maquinaria', description: 'Retroexcavadoras y excavadoras en terreno irregular.', consequences: 'Aplastamiento, muerte.', controls: [
      { h: 'engineering', text: 'Estructura antivuelco y cinturón de seguridad.' },
      { h: 'administrative', text: 'Control diario de la máquina y habilitación del operador.', course: 'operacion_maquinaria' },
    ] },
    { code: 'machine_strike', category: 'mechanical', name: 'Golpes a personas o a cañerías con maquinaria', description: 'Máquinas operando cerca de personas o redes enterradas.', consequences: 'Atropellamiento, rotura de cañería, fuga.', controls: [
      { h: 'engineering', text: 'Alarma de retroceso y cámara.' },
      { h: 'administrative', text: 'Zona de exclusión con señalero y planos de interferencias.', course: 'excavaciones' },
      { h: 'ppe', text: 'Chaleco de alta visibilidad.', ppe: 'chaleco_alta_visibilidad' },
    ] },
    { code: 'whole_body_vibration', category: 'physical', name: 'Vibración de cuerpo entero', description: 'Conducción de maquinaria y vehículos pesados.', consequences: 'Dolor lumbar crónico.', controls: [
      { h: 'engineering', text: 'Asientos con suspensión y mantenimiento de la máquina.' },
      { h: 'administrative', text: 'Pausas y rotación del operador.' },
    ] },
    { code: 'contractor_coordination', category: 'psychosocial', name: 'Coordinación con contratistas en la vía pública', description: 'Equipos externos que ejecutan obras civiles para la empresa.', consequences: 'Incumplimientos de seguridad no detectados, accidentes de terceros.', controls: [
      { h: 'administrative', text: 'Verificación documental del contratista antes de iniciar.', course: 'induccion_contratistas' },
      { h: 'administrative', text: 'Auditorías periódicas en obra.' },
    ] },
    { code: 'sun_heat', category: 'environmental', name: 'Calor y radiación solar', description: 'Recorridos a la intemperie en verano.', consequences: 'Golpe de calor, quemaduras de piel.', controls: [
      { h: 'administrative', text: 'Hidratación, pausas a la sombra y ajuste de horarios.', course: 'estres_termico' },
      { h: 'ppe', text: 'Protector solar y gorra.', ppe: 'proteccion_solar' },
    ] },
    { code: 'slips_falls', category: 'mechanical', name: 'Resbalones, tropiezos y caídas al mismo nivel', description: 'Escaleras domiciliarias, veredas y pisos mojados.', consequences: 'Esguinces, fracturas.', controls: [
      { h: 'administrative', text: 'Revisar el recorrido y mantener orden y limpieza.' },
      { h: 'ppe', text: 'Calzado de seguridad antideslizante.', ppe: 'botines' },
    ] },
    { code: 'odorant_exposure', category: 'chemical', name: 'Exposición al odorizante (mercaptanos)', description: 'Trasvase y manipulación de odorizante en estaciones.', consequences: 'Irritación, náuseas, mareos.', controls: [
      { h: 'engineering', text: 'Sistema de trasvase cerrado.' },
      { h: 'administrative', text: 'Procedimiento de manipulación y de respuesta a derrames.', course: 'manipulacion_quimicos' },
      { h: 'ppe', text: 'Guantes químicos, antiparras y respirador.', ppe: 'proteccion_quimica' },
    ] },
    { code: 'odorant_spill', category: 'environmental', name: 'Derrame de odorizante y falsas alarmas', description: 'El olor intenso puede provocar alarmas de fuga infundadas.', consequences: 'Contaminación, evacuaciones innecesarias.', controls: [
      { h: 'engineering', text: 'Bandeja de contención y kit antiderrames.' },
      { h: 'administrative', text: 'Aviso previo a la central antes de operaciones con olor.' },
    ] },
    { code: 'forklift_traffic', category: 'mechanical', name: 'Autoelevadores y circulación interna', description: 'Movimiento de autoelevadores en depósitos.', consequences: 'Atropellamiento, aplastamiento.', controls: [
      { h: 'engineering', text: 'Circuitos separados para peatones y señalización.' },
      { h: 'administrative', text: 'Operadores habilitados y control diario del autoelevador.', course: 'autoelevadores' },
    ] },
    { code: 'falling_loads', category: 'mechanical', name: 'Caída de cargas y de estanterías', description: 'Materiales almacenados en altura.', consequences: 'Golpes, aplastamiento.', controls: [
      { h: 'engineering', text: 'Estanterías con capacidad señalizada e inspección periódica.' },
      { h: 'ppe', text: 'Casco y calzado de seguridad.', ppe: 'casco' },
    ] },
    { code: 'field_exposure_visits', category: 'physical', name: 'Exposición en campo durante visitas y auditorías', description: 'Supervisores y auditores comparten los riesgos de las cuadrillas que visitan.', consequences: 'Los de la tarea visitada.', controls: [
      { h: 'administrative', text: 'Inducción del lugar visitado antes de ingresar.', course: 'auditoria_en_safer' },
      { h: 'ppe', text: 'Los EPP exigidos en el lugar visitado.', ppe: 'casco' },
    ] },
    { code: 'screen_posture', category: 'ergonomic', name: 'Fatiga visual y posturas en pantalla', description: 'Trabajo prolongado con computadora.', consequences: 'Dolor cervical y lumbar, fatiga visual.', controls: [
      { h: 'engineering', text: 'Puesto ergonómico: silla, monitor y apoyo ajustables.', course: 'ergonomia_oficina' },
      { h: 'administrative', text: 'Pausas activas cada hora.' },
    ] },
    { code: 'work_stress', category: 'psychosocial', name: 'Estrés y carga mental', description: 'Atención de reclamos y de llamados de emergencia.', consequences: 'Agotamiento, ansiedad, ausentismo.', controls: [
      { h: 'administrative', text: 'Pausas programadas y apoyo del supervisor.' },
      { h: 'administrative', text: 'Capacitación en manejo del estrés y de llamados difíciles.', course: 'manejo_conflictos' },
    ] },
    { code: 'office_fire', category: 'fire_explosion', name: 'Incendio y evacuación en oficinas', description: 'Incendio en edificios administrativos y centros de atención.', consequences: 'Quemaduras, intoxicación por humo.', controls: [
      { h: 'engineering', text: 'Detección, matafuegos y vías de evacuación señalizadas.' },
      { h: 'administrative', text: 'Simulacros periódicos y brigada de evacuación.', course: 'evacuacion_incendio' },
    ] },
  ] as HazardSeed[],
  roles: [
    { code: 'network_technician', name: 'Técnico de operación y mantenimiento de redes', description: 'Opera y repara la red de distribución.', hazards: [
      { code: 'gas_leak_explosion', p: 3, s: 5 }, { code: 'trench_collapse', p: 2, s: 5 }, { code: 'road_traffic_works', p: 3, s: 4 }, { code: 'buried_utilities', p: 2, s: 5 }, { code: 'manual_handling', p: 3, s: 2 }, { code: 'noise_vibration', p: 3, s: 2 },
    ] },
    { code: 'emergency_crew', name: 'Cuadrilla de emergencias y fugas', description: 'Atiende fugas y emergencias de la red.', hazards: [
      { code: 'gas_leak_explosion', p: 3, s: 5 }, { code: 'toxic_atmosphere', p: 2, s: 5 }, { code: 'night_fatigue', p: 4, s: 3 }, { code: 'driving_emergency', p: 3, s: 4 }, { code: 'public_aggression', p: 3, s: 3 },
    ] },
    { code: 'regulating_station_technician', name: 'Técnico de estaciones reguladoras de presión', description: 'Mantiene estaciones de regulación y medición.', hazards: [
      { code: 'high_pressure_release', p: 2, s: 5 }, { code: 'gas_leak_explosion', p: 2, s: 5 }, { code: 'confined_vault', p: 2, s: 5 }, { code: 'cathodic_electrical', p: 2, s: 4 }, { code: 'noise_vibration', p: 4, s: 2 }, { code: 'work_at_height', p: 2, s: 4 },
    ] },
    { code: 'service_installer', name: 'Instalador de conexiones y medidores', description: 'Instala y verifica servicios en domicilios.', hazards: [
      { code: 'co_indoor_leak', p: 3, s: 5 }, { code: 'work_at_height', p: 3, s: 3 }, { code: 'dogs_animals', p: 3, s: 2 }, { code: 'driving_emergency', p: 3, s: 4 }, { code: 'lone_work', p: 3, s: 3 },
    ] },
    { code: 'welder_fusion_operator', name: 'Soldador y operador de fusión de cañerías', description: 'Une cañerías de acero o polietileno.', hazards: [
      { code: 'welding_burns_fumes', p: 4, s: 3 }, { code: 'hot_work_gas', p: 2, s: 5 }, { code: 'cathodic_electrical', p: 2, s: 4 }, { code: 'manual_handling', p: 3, s: 2 },
    ] },
    { code: 'machine_operator', name: 'Operador de maquinaria y chofer', description: 'Opera retroexcavadoras, excavadoras y camiones.', hazards: [
      { code: 'machine_rollover', p: 2, s: 5 }, { code: 'machine_strike', p: 3, s: 5 }, { code: 'noise_vibration', p: 4, s: 2 }, { code: 'whole_body_vibration', p: 4, s: 2 },
    ] },
    { code: 'contractor_civil_crew', name: 'Cuadrilla de obras civiles contratista', description: 'Obras en la vía pública para la empresa.', hazards: [
      { code: 'trench_collapse', p: 2, s: 5 }, { code: 'road_traffic_works', p: 3, s: 4 }, { code: 'buried_utilities', p: 2, s: 5 }, { code: 'contractor_coordination', p: 3, s: 3 }, { code: 'manual_handling', p: 3, s: 2 },
    ] },
    { code: 'meter_reader', name: 'Lector de medidores', description: 'Recorre domicilios tomando lecturas.', hazards: [
      { code: 'road_traffic_works', p: 3, s: 3 }, { code: 'dogs_animals', p: 4, s: 2 }, { code: 'public_aggression', p: 3, s: 3 }, { code: 'slips_falls', p: 3, s: 2 }, { code: 'sun_heat', p: 3, s: 2 },
    ] },
    { code: 'odorant_handler', name: 'Manipulador de odorizante en estaciones', description: 'Carga y controla el odorizante.', hazards: [
      { code: 'odorant_exposure', p: 3, s: 3 }, { code: 'odorant_spill', p: 3, s: 3 }, { code: 'gas_leak_explosion', p: 2, s: 5 },
    ] },
    { code: 'warehouse_operator', name: 'Operario de depósito', description: 'Recibe, guarda y despacha materiales.', hazards: [
      { code: 'forklift_traffic', p: 3, s: 4 }, { code: 'falling_loads', p: 3, s: 4 }, { code: 'manual_handling', p: 4, s: 2 },
    ] },
    { code: 'supervisor_auditor', name: 'Supervisor y auditor HSE', description: 'Supervisa cuadrillas y audita en campo.', hazards: [
      { code: 'field_exposure_visits', p: 3, s: 4 }, { code: 'driving_emergency', p: 3, s: 4 }, { code: 'lone_work', p: 2, s: 3 },
    ] },
    { code: 'office_staff', name: 'Personal de oficina y centro de atención', description: 'Administración y atención de llamados.', hazards: [
      { code: 'screen_posture', p: 4, s: 2 }, { code: 'work_stress', p: 3, s: 3 }, { code: 'office_fire', p: 1, s: 5 },
    ] },
  ] as RoleSeed[],
};
