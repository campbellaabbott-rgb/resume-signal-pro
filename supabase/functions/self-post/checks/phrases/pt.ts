import { type LocalePhrases, ps } from "./types.ts";
import { APPS as A, CRYPTO as C } from "./en.ts";

/** Portuguese (pt-BR and pt-PT, folded: no accents). */
export const PT: LocalePhrases = {
  locale: "pt",
  rules: {
    M1: ps("M1.pt", [
      ["named-fee", /\b(?:taxa|tarifa|pagamento|custo|valor|deposito) (?:de |da |do )?(?:inscricao|cadastro|matricula|treinamento|formacao|ativacao|processamento|adesao|admissao|exame|material|kit|uniforme|visto|reserva|abertura|seguro|certificacao)\b/],
      ["refundable", /\b(?:deposito|taxa|valor) reembolsavel\b|\b(?:sera|vai ser) (?:devolvid[oa]|reembolsad[oa])\b/],
      ["kit", /\bkit (?:inicial|de inicio|de boas-vindas|de trabalho)\b/],
      ["pay-first", /\b(?:voce (?:deve|precisa|tera que)|e necessario|precisa|deve)\b[^.]{0,20}\b(?:pagar|depositar|transferir|enviar um pix|fazer um pix)\b/],
      ["pix-fee", /\b(?:pix|boleto)\b[^.]{0,30}\b(?:taxa|valor|inscricao|ativacao)\b|\b(?:taxa|valor)\b[^.]{0,30}\b(?:via )?(?:pix|boleto)\b/],
      ["buy-reimburse", /\b(?:compre|comprar|adquirir)\b[^.]{0,60}\b(?:reembols\w+|devolvid\w+|ressarcid\w+)\b/],
    ]),
    M2: ps("M2.pt", [
      ["account", /\b(?:pagamentos|transferencias|dinheiro|valores|pix)\b[^.]{0,40}\b(?:na|pela|em) (?:sua|tua) (?:propria |pessoal )?conta\b/],
      ["forward", /\b(?:transferir|repassar|reenviar|enviar)\b[^.]{0,20}\b(?:o restante|o dinheiro|os valores|a diferenca|o saldo)\b/],
      ["parcels", /\b(?:receb\w*|reenvi\w*|reembal\w*|reetiquet\w*)\b[^.]{0,30}\b(?:pacotes|encomendas)\b[^.]{0,30}\b(?:em (?:sua )?casa|na sua casa|no seu endereco|reenvi\w*)\b|\breenvie\b/],
      ["gift", /\bcartoes? (?:de )?presente\b|\bgift ?cards?\b/],
    ]),
    M3: ps("M3.pt", [
      ["verb-crypto", new RegExp(String.raw`\b(?:comprar|compre|depositar|deposite|investir|invista|enviar|envie|recarregar|recarregue|transferir)\b(?:\s+\S+){0,4}\s+(?:em )?${C}\b`)],
      ["trading", /\b(?:abrir|abra|criar) (?:uma )?conta (?:de trading|de investimento|na corretora)\b|\bplataforma de investimento\b/],
    ]),
    M4: ps("M4.pt", [
      ["ids", /\b(?:cpf|rg|nif|cartao de cidadao|passaporte|cnh|data de nascimento|numero de seguranca social)\b/],
      ["bank", /\b(?:dados bancarios|conta bancaria|numero da conta|agencia e conta|chave pix|cartao de credito|cartao de debito|senha do banco|iban|cvv)\b/],
      ["selfie", /\bselfie\b[^.]{0,30}\b(?:documento|rg|cnh)\b/],
    ]),
    M5: ps("M5.pt", [
      ["contact-app", new RegExp(String.raw`\b(?:contate|contato|chame|chama|fale|envie|mande|escreva|entrevista|entrevistas|candidate-se|candidatar|adicione|mensagem)\b(?:\s+\S+){0,6}\s+(?:pelo|no|via|por|atraves do|pela)\s+(?:nosso |o )?${A}\b`)],
      ["app-number", new RegExp(String.raw`\b${A}\b[^.\n]{0,25}(?:@[a-z0-9_]{3,}|\+?\d[\d\s().-]{6,}\d)`)],
    ]),
    M6: ps("M6.pt", [["mlm", /\b(?:marketing multinivel|marketing de rede|multinivel|renda passiva|renda residual|liberdade financeira|seja seu proprio chefe|distribuidor independente|recrute (?:amigos|outros))\b/]]),
    P5: ps("P5.pt", [["commission", /\b(?:somente comissao|apenas comissao|so comissao|100 ?% comissao|sem salario fixo|ganhos ilimitados)\b/]]),
    "M7x": ps("M7x.pt", [["adult", /\b(?:acompanhantes?|garotas? de programa|modelo de webcam|camgirl|sugar daddy|conteudo adulto|sem perguntas)\b/]]),
    M8wfh: ps("M8.pt", [["wfh", /\b(?:de casa|em casa|home ?office|pelo celular|online|remoto)\b/]]),
    M8easy: ps("M8.pt", [["easy", /\b(?:sem experiencia|nao precisa de experiencia|trabalho facil|renda garantida|ganhe ate)\b/]]),
    E1: ps("E1.pt", [
      ["age", /\b(?:ate|maximo de|menos de|no maximo) \d\d anos\b|\bidade (?:maxima|entre|limite)\b|\bentre \d\d e \d\d anos\b|\bjovens?\b(?= (?:e dinamic|com|entre))/],
      ["sex", /\b(?:somente|apenas|so) (?:homens|mulheres|moças|mocas|rapazes)\b|\bsexo:? (?:masculino|feminino)\b/],
      ["looks", /\b(?:boa aparencia|aparencia agradavel|bonit[oa]s?)\b/],
      ["photo", /\b(?:curriculo|cv)\b[^.]{0,20}\bcom foto\b/],
      ["native", /\b(?:falante nativo|lingua materna)\b/],
      ["marital", /\b(?:solteiras?|solteiros?|sem filhos)\b(?=[^.]{0,20}(?:requisito|obrigatorio|preferencia|somente|apenas))/],
    ]),
    PJ1: ps("PJ1.pt", [["test", /\b(?:tarefa|projeto|trabalho) (?:de teste|teste|de amostra)\b|\bteste pratico\b/]]),
    PJ1x: ps("PJ1x.pt", [["unpaid", /\b(?:teste|tarefa|amostra) (?:nao (?:remunerad[oa]|pag[oa])|gratuit[oa]|sem pagamento)\b/]]),
    PJ2: ps("PJ2.pt", [["contest", /\b(?:so|somente|apenas) (?:a|o) (?:melhor|escolhid[oa])\b[^.]{0,20}\b(?:e |sera )?pag[oa]\b|\bconcurso de (?:design|logo)\b|\bpagamos se gostarmos\b/]]),
    PJ3: ps("PJ3.pt", [["access", /\b(?:comprar creditos|taxa de acesso|mensalidade para (?:acessar|participar)|taxa da plataforma)\b/]]),
    PJ4: ps("PJ4.pt", [["crypto-pay", new RegExp(String.raw`\b(?:pagamento|pago|remuneracao)\b[^.]{0,15}\bem (?:${C}|tokens)\b|\bairdrop\b`)]]),
    PJ7: ps("PJ7.pt", [["rent", /\b(?:alugue|alugar|empreste|emprestar|venda) (?:sua|tua) conta\b|\bacesso remoto ao seu (?:computador|pc)\b|\busar (?:seu|sua) (?:cpf|nome|identidade|conta) para\b/]]),
    PJ8: ps("PJ8.pt", [["recharge", /\b(?:recarregar|recarregue|recarga)\b (?:\S+ ){0,3}(?:conta|saldo)\b|\bdesbloquear (?:o proximo|mais) (?:conjunto|nivel|tarefas)\b|\bsaldo negativo\b/]]),
    PJ9: ps("PJ9.pt", [["academic", /\b(?:fazer|faca|escrever) (?:meu|minha|meus|minhas) (?:tcc|tese|dissertacao|prova|provas|trabalho da faculdade)\b/]]),
    "PJ10x": ps("PJ10x.pt", [["unlawful", /\b(?:criar|desenvolver) (?:um )?(?:malware|keylogger|ransomware|virus)\b|\b(?:burlar|quebrar) (?:o )?captcha\b|\bavaliacoes falsas\b|\bcontas falsas\b/]]),
    "PJ10a": ps("PJ10a.pt", [["ambig", /\b(?:scraping|clonar (?:a |uma )?voz|clonagem de voz|deepfake)\b/]]),
    PB3: ps("PB3.pt", [["equity", /\b(?:somente|apenas) (?:equity|participacao|acoes)\b|\bpagamento (?:apos|quando) (?:o lancamento|conseguirmos investimento)\b|\bpara seu portfolio\b|\bsem orcamento\b/]]),
  },
  negation: [/\b(?:nunca|jamais|sem custo|gratuit[oa]|nao cobramos|nao pedimos|nao solicitamos|pagamos (?:o|a|os)|a empresa (?:paga|fornece|cobre)|fornecid[oa]s? pela empresa|golpe|fraude|cuidado com)\b/],
  afterHire: [/\b(?:apos (?:a )?(?:contratacao|admissao|oferta)|na admissao)\b|\bdos (?:clientes|funcionarios|pacientes)\b/],
  duty: [/\bvoce (?:vai|ira) \w+\b|\b(?:funcoes|preparacao|instalacao|manutencao|atendimento|entregas|gerir|processar|verificar|manter|responder|planear|atividades|responsabilidades|requisitos|buscamos|oferecemos|experiencia (?:em|com)|voce vai|voce ira|sera responsavel|entregaveis|escopo|apoiar|gerenciar|desenvolver|preparar|atender|vender|dirigir|limpar|ensinar|cuidar)\b/],
  paidTest: [/\b(?:remunerad[oa]|pag[oa]|pagamos o teste)\b/],
  eeo: [/\b(?:independentemente de|sem distincao|igualdade de oportunidades|nao discriminamos)\b/],
  permitted: [/\b(?:com (?:o )?consentimento|com autorizacao|dados publicos|nossos proprios|detectar|deteccao)\b/],
  onTop: [/\b(?:alem de|mais (?:um )?salario fixo|salario fixo|fixo \+)\b/],
};
