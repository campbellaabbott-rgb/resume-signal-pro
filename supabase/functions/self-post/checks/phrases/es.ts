import { type LocalePhrases, ps } from "./types.ts";
import { APPS as A, CRYPTO as C } from "./en.ts";

/** Spanish (folded: no accents). */
export const ES: LocalePhrases = {
  locale: "es",
  rules: {
    M1: ps("M1.es", [
      ["named-fee", /\b(?:cuota|tarifa|pago|cargo|costo|coste|tasa|deposito|abono)s? (?:de |por )?(?:inscripcion|registro|capacitacion|formacion|tramitacion|tramite|activacion|matricula|alta|ingreso|admision|seleccion|examen|material(?:es)?|kit|uniforme|equipo|visa|medico|reserva|gestion|apertura|verificacion|certificacion|antecedentes)\b/],
      ["refundable", /\b(?:deposito|pago|cuota) reembolsable\b|\b(?:se (?:te |le )?(?:devolvera|reembolsara|reintegrara))\b/],
      ["starter-kit", /\bkit (?:de inicio|inicial|de bienvenida|de trabajo)\b/],
      ["pay-first", /\b(?:debes|debe|deberas|debera|tienes que|tiene que|hay que|es necesario|necesitas)\b[^.]{0,20}\b(?:pagar|abonar|depositar|transferir|enviar)\b/],
      ["fee-amount", /\b(?:cuota|tarifa|pago unico|deposito)\b[^.\n]{0,20}(?:[$€]\s?\d|\d+ ?(?:euros|pesos|dolares|usd|eur|mxn))/],
      ["buy-reimburse", /\b(?:compra|comprar|adquirir)\b[^.]{0,60}\b(?:reembols\w+|devolve\w+|reintegr\w+)\b/],
    ]),
    M2: ps("M2.es", [
      ["receive-payments", /\b(?:recib\w*|cobrar|gestionar) (?:pagos|transferencias|fondos|dinero|depositos)\b[^.]{0,40}\b(?:en (?:tu|su) cuenta|a nombre de|de (?:nuestros|los) clientes|por cuenta de)\b/],
      ["through-account", /\b(?:pagos|transferencias|fondos|dinero)\b[^.]{0,30}\b(?:a traves de|en|mediante|por) (?:tu|su) (?:propia |personal )?cuenta\b/],
      ["forward-money", /\b(?:transferir|reenviar|enviar|girar)\b[^.]{0,20}\b(?:el dinero|los fondos|el resto|la diferencia|el saldo)\b/],
      ["reship", /\b(?:reenvi\w*|reempaquet\w*|reetiquet\w*) (?:los |las )?(?:paquetes|envios|pedidos|productos)\b|\brecib\w* (?:\S+ )?(?:paquetes|envios|pedidos) en (?:tu|su) (?:casa|domicilio|direccion)\b|\breenvialos\b/],
      ["check", /\b(?:cheque)\b[^.]{0,80}\b(?:deposita|cobra)\w*\b[^.]{0,80}\b(?:envia|transfiere|devuelve|compra)\w*/],
      ["gift-cards", /\btarjetas? de regalo\b/],
    ]),
    M3: ps("M3.es", [
      ["verb-crypto", new RegExp(String.raw`\b(?:comprar|compra|depositar|deposita|invertir|invierte|enviar|envia|recargar|recarga|fondear|transferir|pagar)\b(?:\s+\S+){0,4}\s+(?:en |con )?${C}\b`)],
      ["trading-account", /\b(?:abrir|abre|crear|registrar)\b (?:una )?cuenta de (?:trading|inversion|criptomonedas)\b|\bplataforma de inversion\b/],
      ["paid-in", new RegExp(String.raw`\b(?:pago|pagado|salario|sueldo)\b[^.]{0,15}\ben ${C}\b`)],
    ]),
    M4: ps("M4.es", [
      ["ids", /\b(?:numero de seguro social|nss|curp|rfc|dni|nie|cedula|pasaporte|ine)\b/],
      ["bank", /\b(?:datos bancarios|cuenta bancaria|numero de cuenta|clabe|iban|numero de tarjeta|tarjeta de credito|tarjeta de debito|cvv|contrasena|clave bancaria)\b/],
      ["selfie", /\bselfie\b[^.]{0,30}\b(?:documento|identificacion|dni|pasaporte)\b|\bfoto de (?:tu|su) (?:dni|identificacion|pasaporte|cedula)\b/],
      ["dob", /\bfecha de nacimiento\b/],
    ]),
    M5: ps("M5.es", [
      ["contact-app", new RegExp(String.raw`\b(?:contacta|contactanos|escribe|escribenos|escribir|envia|enviar|manda|agrega|habla|comunicate|entrevista(?:s)?|chatea|mensaje|aplica|postula(?:te)?)\b(?:\s+\S+){0,6}\s+(?:por|via|a traves de|en|al)\s+(?:nuestro |el |mi )?${A}\b`)],
      ["app-number", new RegExp(String.raw`\b${A}\b[^.\n]{0,25}(?:@[a-z0-9_]{3,}|\+?\d[\d\s().-]{6,}\d)`)],
      ["app-interview", new RegExp(String.raw`\b(?:entrevista|reclutador|recursos humanos|gerente)\b(?:\s+\S+){0,5}\s+(?:por|via|en)\s+${A}\b`)],
    ]),
    M6: ps("M6.es", [
      ["mlm", /\b(?:marketing multinivel|mercadeo en red|multinivel|red de distribuidores|tu propia red|recluta(?:r)? (?:a )?(?:otros|amigos|familiares|personas|tu red|tu equipo)|(?:cada|por) nivel(?:es)? (?:de|en) tu (?:red|equipo)|ingresos (?:residuales|pasivos)|libertad financiera|se tu propio jefe|distribuidor independiente|empresario independiente)\b/],
    ]),
    P5: ps("P5.es", [
      ["commission", /\b(?:solo comision|solamente comision|100 ?% comision|unicamente comisiones|sin (?:sueldo|salario) (?:base|fijo)|ganancias ilimitadas|ingresos ilimitados)\b/],
    ]),
    "M7x": ps("M7x.es", [
      ["adult", /\b(?:scort|escorts? (?:vip|de lujo|independientes?)|acompanantes? (?:vip|de lujo)|modelo webcam|modelos webcam|chicas webcam|sugar daddy|sugar baby|contenido para adultos|sin preguntas)\b/],
    ]),
    M8wfh: ps("M8.es", [["wfh", /\b(?:desde (?:casa|tu casa|tu celular|tu movil)|trabajo en casa|trabajo remoto|en linea|online)\b/]]),
    M8easy: ps("M8.es", [["easy", /\b(?:sin experiencia|no se requiere experiencia|facil|sencillo|cualquiera puede|ganancias garantizadas|gana hasta|solo \d+ horas)\b/]]),
    E1: ps("E1.es", [
      ["age", /\b(?:menores? de|maximo|hasta|no mayor(?:es)? de) \d\d anos\b|\bedad (?:maxima|entre|de \d\d a \d\d|limite)\b|\bentre \d\d y \d\d anos\b|\bjovenes?\b(?= (?:y|con|dinamic|entre|de))/],
      ["sex", /\b(?:solo|unicamente|exclusivamente) (?:hombres|mujeres|varones|chicas|chicos|senoritas)\b|\bsexo:? (?:masculino|femenino)\b|\b(?:hombres|mujeres|senoritas) (?:solamente|unicamente)\b/],
      ["marital", /\b(?:solteras?|solteros?|sin hijos|casadas?) (?:solamente|unicamente)?\b(?=[^.]{0,20}(?:requisito|indispensable|preferente|solamente|unicamente|preferiblemente))|\b(?:estado civil):? (?:soltera?|casada?)\b/],
      ["looks", /\b(?:buena presencia|excelente presencia|presencia agradable|bien parecid[oa]|atractiv[oa]s?|tez clara|estatura minima)\b/],
      ["photo", /\b(?:cv|curriculum|hoja de vida)\b[^.]{0,20}\bcon (?:foto|fotografia)\b|\b(?:adjuntar|enviar|incluir) (?:una )?(?:foto|fotografia)\b/],
      ["native", /\b(?:hablante nativo|nativo de|lengua materna)\b/],
      ["religion-nat", /\b(?:solo|unicamente) (?:catolicos|cristianos|nacionales|mexicanos|espanoles|colombianos|argentinos)\b|\bno (?:extranjeros|inmigrantes)\b/],
    ]),
    PJ1: ps("PJ1.es", [["test", /\b(?:tarea|prueba|proyecto|trabajo) (?:de prueba|de muestra|previ[oa])\b|\bprueba tecnica\b|\bdemuestra (?:tus|que tienes) habilidades\b/]]),
    PJ1x: ps("PJ1x.es", [["unpaid", /\b(?:prueba|tarea|muestra) (?:no (?:remunerada|pagada)|gratuita|sin pago|gratis)\b|\bsin pago\b[^.]{0,20}\b(?:prueba|tarea)\b/]]),
    PJ2: ps("PJ2.es", [["contest", /\b(?:solo|unicamente) (?:se paga|pagamos) (?:la |el )?(?:mejor|propuesta elegida|ganador)\b|\bla mejor propuesta gana\b|\bconcurso de (?:diseno|logo)\b|\bpagamos si nos gusta\b/]]),
    PJ3: ps("PJ3.es", [["pay-access", /\b(?:comprar|compra|pagar)\b (?:\S+ ){0,2}(?:creditos|membresia|acceso|suscripcion)\b|\bcuota de (?:acceso|membresia|plataforma)\b/]]),
    PJ4: ps("PJ4.es", [["crypto-pay", new RegExp(String.raw`\b(?:pago|pagamos|pagado)\b[^.]{0,15}\ben (?:${C}|tokens)\b|\bairdrop\b|\bpreventa de tokens\b`)]]),
    PJ7: ps("PJ7.es", [["rent", /\b(?:alquila|alquilar|presta|prestar|vender|vende) (?:tu|su) cuenta\b|\busar (?:tu|su) (?:identidad|cuenta bancaria|nombre) para\b|\bacceso remoto a (?:tu|su) (?:computadora|ordenador|pc)\b|\binstala(?:r)? (?:nuestro|el) (?:programa|software|app)\b[^.]{0,30}\b(?:en tu|para trabajar)\b/]]),
    PJ8: ps("PJ8.es", [["recharge", /\b(?:recarga|recargar|recargue)\b (?:\S+ ){0,3}(?:cuenta|saldo)\b|\bdesbloquea(?:r)? (?:el siguiente|mas|nuevas?) (?:conjunto|tareas|nivel|pedidos)\b|\bsaldo negativo\b|\bcalificar productos\b/]]),
    PJ9: ps("PJ9.es", [["academic", /\b(?:hacer|haz|haga|hagas|realizar|realice|escribir|escriba|presentar|tomar|tome) (?:mi|mis|nuestra) (?:tesis|examen(?:es)?|tarea|tareas|trabajo final|clase en linea|curso)\b|\b(?:examen|tesis|tarea|clase)\b[^.]{0,40}\bpor mi\b/]]),
    "PJ10x": ps("PJ10x.es", [["unlawful", /\bdeepfake de (?:una persona real|un famoso|mi ex)\b|\bsin (?:su )?consentimiento\b(?=[^.]{0,40}(?:voz|cara|imagen|deepfake))|\b(?:crear|desarrollar) (?:un )?(?:malware|keylogger|ransomware|troyano)\b|\b(?:saltar|evadir|resolver) (?:el )?captcha\b|\bresenas falsas\b|\bcuentas falsas\b/]]),
    "PJ10a": ps("PJ10a.es", [["ambig", /\b(?:scraping|clonar (?:la |una )?voz|clonacion de voz|deepfake)\b/]]),
    PB3: ps("PB3.es", [["equity", /\b(?:pago|pagado|pagamos) (?:solo |unicamente )?en acciones\b|\b(?:solo|unicamente) (?:acciones|equity|participacion)\b|\bpago cuando (?:lancemos|consigamos inversion|tengamos ingresos)\b|\b(?:para tu portafolio|buena exposicion)\b|\bsin presupuesto\b/]]),
  },
  negation: [/\b(?:nunca|jamas|no (?:te |le )?(?:pediremos|cobramos|solicitamos|pedimos)|sin costo|sin cargo|gratis|gratuit[oa]|cubrimos|pagamos (?:nosotros|el|la|tu)|a cargo de la empresa|la empresa (?:paga|cubre)|estafa|fraude|cuidado con)\b/],
  afterHire: [/\b(?:tras|despues de|una vez) (?:la )?(?:contratacion|oferta|incorporacion|contratad[oa])\b|\bde (?:los )?(?:clientes|empleados|pacientes)\b/],
  duty: [/\b\w{3,}(?:aras|eras|iras)\b|\b(?:funciones|responsabilidades|tareas|requisitos|buscamos|ofrecemos|experiencia en|seras responsable|te encargaras|apoyar|gestionar|atender|desarrollar|disenar|preparar|realizar|entregables|necesitamos|alcance|vender|conducir|limpiar|cocinar|ensenar|cuidar)\b/],
  paidTest: [/\b(?:pagada|remunerada|pagamos (?:la|el) prueba|se paga)\b/],
  eeo: [/\b(?:sin distincion de|independientemente de|igualdad de oportunidades|no discriminamos|sin importar)\b/],
  permitted: [/\b(?:con (?:su )?consentimiento|con permiso|datos publicos|nuestros propios|detectar|deteccion)\b/],
  onTop: [/\b(?:ademas de|mas (?:un )?(?:sueldo|salario) base|sueldo base|salario base|adicional a)\b/],
};
