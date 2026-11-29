import type { FirstDayVoiceClip } from "./narration";

// Word boundaries come from the shipped recordings, in centiseconds.
export const dubbedRecordings: Partial<Record<FirstDayVoiceClip, {
  words: string;
  times: readonly (readonly [start: number, end: number])[];
}>> = {
  "dub-ending": {
    words: "Aula concluída! Você conheceu Ana e Leo. Amanhã no almoço, vocês se encontram de novo na mesma mesa.",
    times: [[0, 32], [32, 122], [160, 180], [180, 240], [240, 286], [286, 316], [316, 346], [386, 434], [434, 458], [458, 512], [524, 548], [548, 564], [564, 604], [604, 624], [624, 662], [662, 682], [682, 726], [726, 764]],
  },
  "dub-p08-ana": {
    words: "Here, look.",
    times: [[0, 30], [66, 86]],
  },
  "dub-p08-drag": {
    words: "Leve a palavra destacada até o balão.",
    times: [[0, 38], [38, 52], [52, 80], [80, 166], [166, 206], [206, 224], [224, 260]],
  },
  "dub-p08-intro": {
    words: "Rafael repara num desenho no gibi.",
    times: [[0, 44], [44, 108], [108, 132], [132, 188], [188, 204], [204, 238]],
  },
  "dub-p08-rafael": {
    words: "Wow! Can you show me?",
    times: [[0, 30], [72, 90], [90, 102], [102, 120], [120, 136]],
  },
  "dub-p08-reply-setup": {
    words: "Ana inclina o gibi na direção de Rafael.",
    times: [[0, 34], [34, 100], [100, 112], [112, 142], [142, 168], [168, 208], [208, 226], [226, 272]],
  },
  "dub-p09-ana": {
    words: "I know, right?",
    times: [[0, 16], [16, 52], [72, 90]],
  },
  "dub-p09-intro": {
    words: "Agora Rafael consegue ver o desenho inteiro.",
    times: [[0, 46], [70, 94], [94, 132], [132, 164], [164, 178], [178, 220], [220, 278]],
  },
  "dub-p09-rafael": {
    words: "That's so cool!",
    times: [[0, 38], [38, 58], [58, 98]],
  },
  "dub-p09-reply-setup": {
    words: "Ana dá um sorriso.",
    times: [[0, 34], [34, 52], [52, 66], [66, 142]],
  },
  "dub-p10-here": {
    words: "It's here.",
    times: [[0, 30], [30, 52]],
  },
  "dub-p10-here-setup": {
    words: "Rafael aponta para a mochila ao lado dos pés.",
    times: [[0, 46], [46, 104], [104, 132], [132, 152], [152, 190], [190, 218], [218, 244], [244, 274], [274, 314]],
  },
  "dub-p10-intro": {
    words: "No pátio, Rafael fala sobre onde está a mochila. Repare nos gestos dele nos três quadros.",
    times: [[0, 16], [16, 82], [100, 128], [128, 168], [168, 206], [206, 238], [238, 270], [270, 286], [286, 330], [382, 410], [410, 438], [438, 484], [484, 520], [520, 542], [542, 570], [570, 630]],
  },
  "dub-p10-there": {
    words: "It's there.",
    times: [[0, 24], [24, 46]],
  },
  "dub-p10-there-setup": {
    words: "Agora, ele aponta para a mochila no outro banco.",
    times: [[0, 46], [66, 80], [80, 112], [112, 142], [142, 164], [164, 204], [204, 224], [224, 258], [258, 302]],
  },
  "dub-p10-where": {
    words: "Where is the bag?",
    times: [[0, 30], [30, 42], [42, 52], [52, 86]],
  },
  "dub-p10-where-setup": {
    words: "Rafael abre as mãos e pergunta pela mochila.",
    times: [[0, 42], [42, 70], [70, 84], [84, 148], [148, 164], [164, 200], [200, 238], [238, 296]],
  },
  "dub-p11-here": {
    words: "My notebook is here.",
    times: [[0, 18], [18, 48], [48, 80], [80, 104]],
  },
  "dub-p11-here-note": {
    words: "O caderno está perto da Ana. Por isso, ela diz “here”.",
    times: [[0, 12], [12, 58], [58, 80], [80, 118], [118, 142], [142, 170], [208, 224], [224, 262], [262, 296], [296, 332], [376, 398]],
  },
  "dub-p11-intro": {
    words: "Para perguntar onde está o caderno, Ana diz, Where is my notebook? Com o caderno ao lado, ela diz, It's here. No outro banco, it's there.",
    times: [[0, 16], [16, 84], [84, 120], [120, 148], [148, 160], [160, 220], [246, 262], [262, 286], [356, 366], [366, 384], [384, 400], [400, 440], [512, 522], [522, 536], [536, 576], [576, 584], [584, 628], [648, 664], [664, 708], [742, 762], [762, 790], [832, 854], [854, 880], [880, 926], [972, 998], [998, 1022]],
  },
  "dub-p11-there": {
    words: "My notebook is there.",
    times: [[0, 20], [20, 52], [52, 78], [78, 102]],
  },
  "dub-p11-there-note": {
    words: "Ana diz “there” porque o caderno está num banco mais longe dela.",
    times: [[0, 28], [28, 50], [50, 112], [148, 164], [164, 184], [184, 228], [228, 248], [248, 266], [266, 290], [290, 324], [324, 368], [368, 408]],
  },
  "dub-p11-where": {
    words: "Where is my notebook?",
    times: [[0, 24], [24, 42], [42, 56], [56, 92]],
  },
  "dub-p11-where-note": {
    words: "Ana começa com “where” quando quer perguntar ao Rafael onde está o caderno.",
    times: [[0, 28], [28, 74], [74, 102], [124, 146], [180, 198], [198, 218], [218, 274], [274, 288], [288, 330], [366, 384], [384, 420], [420, 432], [432, 498]],
  },
  "dub-p12-ana": {
    words: "It's there.",
    times: [[0, 30], [30, 54]],
  },
  "dub-p12-intro": {
    words: "No pátio, Rafael procura o gibi.",
    times: [[0, 18], [18, 82], [104, 142], [142, 200], [200, 214], [214, 244]],
  },
  "dub-p12-question": {
    words: "Monte a pergunta de Rafael para descobrir onde está o gibi.",
    times: [[0, 34], [34, 44], [44, 76], [76, 106], [106, 152], [152, 190], [190, 240], [240, 292], [292, 324], [324, 336], [336, 368]],
  },
  "dub-p12-question-hint": {
    words: "Comece com a palavra que significa onde?",
    times: [[0, 44], [44, 62], [62, 74], [74, 114], [114, 140], [140, 206], [206, 280]],
  },
  "dub-p12-rafael": {
    words: "Where is the comic?",
    times: [[0, 30], [30, 42], [42, 52], [52, 84]],
  },
  "dub-p12-reply": {
    words: "Observe a cena. O que a Ana responde?",
    times: [[0, 48], [48, 68], [68, 102], [150, 156], [156, 172], [172, 184], [184, 200], [200, 288]],
  },
  "dub-p12-reply-hint": {
    words: "Ana já sabe onde está o gibi. Repare na distância.",
    times: [[0, 26], [26, 48], [48, 96], [96, 114], [114, 140], [140, 150], [150, 182], [226, 262], [262, 278], [278, 344]],
  },
  "dub-p12-reply-setup": {
    words: "Ana aponta para o gibi num banco mais distante.",
    times: [[0, 34], [34, 84], [84, 112], [112, 130], [130, 176], [176, 196], [196, 218], [218, 250], [250, 326]],
  },
  "dub-p13-ana-first": {
    words: "I loved it!",
    times: [[0, 18], [18, 74], [74, 120]],
  },
  "dub-p13-ana-second": {
    words: "Oh, Leo, this is Rafael, our new classmate.",
    times: [[0, 22], [50, 72], [116, 130], [130, 146], [146, 198], [228, 242], [242, 254], [254, 306]],
  },
  "dub-p13-intro": {
    words: "Léo se aproxima da mesa.",
    times: [[0, 40], [40, 58], [58, 122], [122, 130], [130, 172]],
  },
  "dub-p13-leo-first": {
    words: "Hi, Ana! I see you finished the comic.",
    times: [[0, 24], [24, 52], [96, 110], [110, 128], [128, 138], [138, 160], [160, 180], [180, 206]],
  },
  "dub-p13-leo-second": {
    words: "Did you like it?",
    times: [[0, 18], [18, 30], [30, 48], [48, 70]],
  },
  "dub-p13-prompt": {
    words: "Monte a pergunta do Léo para a Ana.",
    times: [[0, 34], [34, 48], [48, 80], [80, 118], [118, 152], [152, 182], [182, 200], [200, 224]],
  },
  "dub-p14-leo-first": {
    words: "Nice to meet you, Rafael.",
    times: [[0, 20], [20, 36], [36, 48], [48, 68], [76, 100]],
  },
  "dub-p14-leo-second": {
    words: "Do you like comics too?",
    times: [[0, 18], [18, 28], [28, 44], [44, 80], [80, 110]],
  },
  "dub-p14-prompt-leo": {
    words: "Monte a resposta do leo.",
    times: [[0, 34], [34, 46], [46, 82], [82, 122], [122, 158]],
  },
  "dub-p14-prompt-rafael": {
    words: "Cumprimente o Léo.",
    times: [[0, 70], [70, 90], [90, 120]],
  },
  "dub-p14-rafael": {
    words: "Hello Leo nice to meet you",
    times: [[0, 24], [24, 58], [58, 110], [110, 128], [128, 144], [144, 172]],
  },
  "dub-p15-intro": {
    words: "Você pode apresentar alguém com “This is…” ou “Meet…”. Veja como a Ana apresenta Rafael e Léo.",
    times: [[0, 22], [22, 48], [48, 100], [100, 128], [128, 170], [170, 245], [245, 282], [282, 320], [320, 380], [454, 484], [484, 508], [508, 522], [522, 546], [546, 612], [612, 658], [658, 700], [700, 722]],
  },
  "dub-p15-leo-setup": {
    words: "Agora, Ana fala com Rafael e apresenta Leo.",
    times: [[0, 50], [74, 96], [96, 128], [128, 154], [154, 202], [202, 244], [244, 296], [296, 322]],
  },
  "dub-p15-meet-rafael": {
    words: "Leo, meet Rafael",
    times: [[0, 34], [72, 86], [86, 126]],
  },
  "dub-p15-meet-setup": {
    words: "Ana convida Léo a conhecer Rafael.",
    times: [[0, 34], [34, 90], [90, 124], [124, 150], [150, 186], [186, 236]],
  },
  "dub-p15-rafael-setup": {
    words: "Ana olha para Léo e indica Rafael.",
    times: [[0, 34], [58, 70], [70, 98], [98, 144], [144, 168], [168, 214], [214, 258]],
  },
  "dub-p15-this-leo": {
    words: "Rafael, this is Leo.",
    times: [[0, 60], [92, 112], [112, 146], [146, 174]],
  },
  "dub-p15-this-rafael": {
    words: "This is Rafael.",
    times: [[0, 30], [30, 50], [50, 84]],
  },
  "dub-p16-intro": {
    words: "“This” indica alguém que está perto, como “esse” ou “essa”. Ana usa “This is” antes do nome para apresentar a pessoa.",
    times: [[0, 56], [74, 114], [114, 136], [136, 152], [152, 174], [174, 230], [264, 288], [288, 352], [352, 394], [394, 452], [514, 536], [536, 576], [576, 619], [619, 640], [642, 722], [722, 742], [742, 778], [778, 806], [806, 868], [868, 880], [880, 918]],
  },
  "dub-p16-meet-leo": {
    words: "Rafael, meet Leo.",
    times: [[0, 46], [46, 100], [100, 140]],
  },
  "dub-p16-meet-note": {
    words: "Ana chama Rafael e usa “meet Leo” para convidá-lo a conhecer Léo.",
    times: [[0, 28], [28, 62], [62, 118], [118, 154], [154, 190], [190, 244], [244, 296], [296, 342], [342, 412], [412, 420], [420, 456], [456, 496]],
  },
  "dub-p16-this-note": {
    words: "Ana chama leo antes da vírgula, depois diz, This is Rafael para apresentar Rafael.",
    times: [[0, 34], [34, 76], [76, 108], [108, 152], [152, 176], [176, 230], [264, 300], [300, 380], [380, 438], [438, 456], [456, 494], [494, 556], [556, 612], [612, 654]],
  },
  "dub-p16-this-rafael": {
    words: "Leo, this is Rafael.",
    times: [[0, 26], [66, 90], [90, 116], [116, 156]],
  },
  "dub-p17-complete": {
    words: "Boa! Você cumprimentou o Léo na hora certa.",
    times: [[0, 58], [82, 106], [106, 160], [160, 186], [186, 208], [208, 224], [224, 246], [246, 308]],
  },
  "dub-p17-prompt": {
    words: "Ana acabou de apresentar vocês. O que você diz ao Léo?",
    times: [[0, 30], [30, 76], [76, 104], [104, 152], [152, 198], [252, 258], [258, 270], [270, 294], [294, 320], [334, 349], [349, 372]],
  },
  "dub-p17-rafael": {
    words: "Nice to meet you!",
    times: [[0, 18], [18, 36], [36, 52], [52, 74]],
  },
  "dub-p18-ana-first": {
    words: "Oh, Rafael, this is actually Leo’s comic. He lent it to me.",
    times: [[0, 20], [40, 102], [136, 148], [148, 162], [162, 200], [200, 254], [254, 284], [334, 346], [346, 360], [360, 380], [380, 392], [392, 408]],
  },
  "dub-p18-ana-second": {
    words: "He loves comics and has a huge collection.",
    times: [[0, 18], [18, 64], [64, 110], [110, 154], [154, 172], [172, 190], [190, 240], [240, 288]],
  },
  "dub-p18-prompt": {
    words: "Peça o gibi emprestado ao Léo.",
    times: [[0, 36], [36, 53], [53, 87], [87, 146], [146, 160], [160, 194]],
  },
  "dub-p18-rafael": {
    words: "Wow, really? Leo, would you lend me this one?",
    times: [[0, 30], [56, 86], [162, 180], [210, 234], [234, 246], [246, 262], [262, 274], [274, 292], [292, 310]],
  },
  "dub-p19-leo-first": {
    words: "Sure, man, you can take this one today.",
    times: [[0, 26], [40, 48], [84, 94], [94, 104], [104, 118], [118, 134], [134, 150], [150, 174]],
  },
  "dub-p19-leo-second": {
    words: "And if you want, I can bring the new issue tomorrow too.",
    times: [[0, 16], [16, 30], [30, 38], [38, 66], [100, 114], [114, 128], [128, 142], [142, 158], [158, 172], [172, 196], [196, 236], [236, 270]],
  },
  "dub-p19-prompt": {
    words: "Monte a oferta do Léo.",
    times: [[0, 38], [38, 52], [52, 92], [92, 116], [116, 150]],
  },
  "dub-p20-ask": {
    words: "Can I take it?",
    times: [[0, 18], [18, 30], [30, 48], [48, 72]],
  },
  "dub-p20-ask-setup": {
    words: "Leo pergunta se pode levar o copo.",
    times: [[0, 30], [30, 84], [84, 112], [112, 140], [140, 170], [170, 190], [190, 242]],
  },
  "dub-p20-help": {
    words: "Can you take it?",
    times: [[0, 20], [20, 34], [34, 54], [54, 74]],
  },
  "dub-p20-help-setup": {
    words: "Léo pede ajuda com a bandeja.",
    times: [[0, 38], [38, 72], [72, 106], [106, 140], [140, 148], [148, 208]],
  },
  "dub-p20-intro": {
    words: "Take, quer dizer, levar. Veja quem leva.",
    times: [[0, 38], [82, 86], [86, 120], [156, 186], [234, 276], [276, 296], [296, 332]],
  },
  "dub-p20-permit": {
    words: "You can take it.",
    times: [[0, 16], [16, 28], [28, 48], [48, 70]],
  },
  "dub-p20-permit-setup": {
    words: "Léo oferece o gibi a Rafael.",
    times: [[0, 36], [36, 108], [108, 120], [120, 150], [150, 172], [172, 214]],
  },
  "dub-p21-ask": {
    words: "Can I take it?",
    times: [[0, 18], [18, 30], [30, 50], [50, 68]],
  },
  "dub-p21-ask-note": {
    words: "Troque “you”, que quer dizer “você”, por “I”, que quer dizer “eu”. Agora Léo pergunta se ele mesmo pode levar o copo.",
    times: [[0, 42], [42, 98], [136, 137], [137, 154], [154, 182], [182, 238], [286, 304], [304, 350], [388, 389], [389, 404], [404, 436], [436, 486], [554, 588], [606, 622], [622, 652], [652, 692], [692, 718], [718, 758], [758, 780], [780, 812], [812, 830], [830, 874]],
  },
  "dub-p21-help": {
    words: "Can you take it?",
    times: [[0, 22], [22, 34], [34, 54], [54, 78]],
  },
  "dub-p21-help-note": {
    words: "Troque “you can” por “can you”. Agora Léo pergunta se a Ana pode levar a bandeja.",
    times: [[0, 40], [40, 84], [84, 116], [168, 182], [182, 230], [230, 266], [326, 364], [386, 406], [406, 446], [446, 472], [472, 482], [482, 498], [498, 534], [534, 572], [572, 590], [590, 642]],
  },
  "dub-p21-intro": {
    words: "Aqui, “take” quer dizer “levar”. Use esse verbo quando alguém pega algo para levar a outro lugar, como o gibi, a bandeja ou o copo.",
    times: [[0, 40], [90, 112], [112, 162], [162, 198], [198, 256], [316, 338], [338, 362], [362, 404], [404, 428], [428, 452], [452, 484], [484, 536], [536, 560], [560, 590], [590, 610], [610, 642], [642, 680], [716, 742], [742, 764], [764, 794], [828, 836], [836, 902], [902, 934], [934, 956], [956, 1000]],
  },
  "dub-p21-permit": {
    words: "You can take it.",
    times: [[0, 16], [16, 28], [28, 48], [48, 72]],
  },
  "dub-p21-permit-note": {
    words: "Em “you can”, Léo diz ao Rafael que ele pode levar o gibi.",
    times: [[0, 24], [24, 68], [68, 102], [176, 196], [196, 210], [210, 230], [230, 268], [268, 298], [298, 310], [310, 340], [340, 376], [376, 396], [396, 424]],
  },
  "dub-p22-complete": {
    words: "Boa! Você pediu o gibi emprestado.",
    times: [[0, 54], [86, 110], [110, 150], [150, 170], [170, 194], [194, 266]],
  },
  "dub-p22-prompt": {
    words: "Peça ao Léo para te emprestar o gibi hoje.",
    times: [[0, 34], [34, 56], [56, 84], [84, 106], [106, 122], [122, 160], [160, 178], [178, 208], [208, 252]],
  },
  "dub-p22-rafael": {
    words: "Would you lend me your comic today, Leo?",
    times: [[0, 16], [16, 32], [32, 56], [56, 72], [72, 86], [86, 118], [118, 148], [170, 180]],
  },
  "dub-p23-intro": {
    words: "Léo vai trazer a edição nova amanhã.",
    times: [[0, 34], [34, 48], [48, 80], [80, 98], [98, 132], [132, 166], [166, 222]],
  },
  "dub-p23-leo": {
    words: "Right here.",
    times: [[0, 22], [22, 56]],
  },
  "dub-p23-prompt-leo": {
    words: "Monte a fala do Leo para confirmar o lugar.",
    times: [[0, 34], [34, 48], [48, 72], [72, 98], [98, 126], [126, 158], [158, 222], [222, 236], [236, 268]],
  },
  "dub-p23-prompt-rafael": {
    words: "Pergunte se vocês vão se ver amanhã no almoço.",
    times: [[0, 40], [40, 66], [66, 96], [96, 118], [118, 138], [138, 158], [158, 204], [204, 224], [224, 276]],
  },
  "dub-p23-rafael": {
    words: "Tomorrow at lunch?",
    times: [[0, 38], [38, 68], [68, 98]],
  },
  "dub-p24-example-intro": {
    words: "Veja outras formas de agradecer.",
    times: [[0, 42], [42, 84], [84, 126], [126, 146], [146, 212]],
  },
  "dub-p24-intro": {
    words: "Léo empresta o gibi, e Rafael agradece pelo favor.",
    times: [[0, 24], [24, 79], [79, 94], [94, 126], [126, 178], [178, 228], [228, 314], [314, 334], [334, 374]],
  },
  "dub-p24-prompt": {
    words: "Agradeça ao leo.",
    times: [[0, 78], [78, 92], [92, 126]],
  },
  "dub-p24-rafael": {
    words: "Thanks man.",
    times: [[0, 34], [34, 58]],
  },
  "dub-p24-thank-you": {
    words: "Thank you.",
    times: [[0, 26], [26, 58]],
  },
  "dub-p24-thanks-a-lot": {
    words: "Thanks a lot!",
    times: [[0, 26], [26, 38], [38, 58]],
  },
  "dub-p25-ana": {
    words: "Basketball after class?",
    times: [[0, 52], [52, 78], [78, 106]],
  },
  "dub-p25-intro": {
    words: "Ana chama os dois pra jogar depois da aula.",
    times: [[0, 26], [26, 64], [64, 80], [80, 102], [102, 124], [124, 150], [150, 190], [190, 218], [218, 252]],
  },
  "dub-p26-intro": {
    words: "O sinal toca, Rafael se levanta.",
    times: [[0, 24], [24, 48], [48, 100], [152, 188], [188, 212], [212, 276]],
  },
  "dub-p26-prompt": {
    words: "Aceite o convite da Ana.",
    times: [[0, 50], [50, 60], [60, 104], [104, 124], [124, 156]],
  },
  "dub-p26-rafael": {
    words: "I'm in!",
    times: [[0, 28], [28, 46]],
  },
  "dub-p27-intro": {
    words: "Na porta, Rafael confirma que vai ver os amigos quando a aula acabar.",
    times: [[0, 16], [16, 68], [98, 130], [130, 198], [198, 212], [212, 226], [226, 242], [242, 260], [260, 294], [294, 336], [336, 352], [352, 370], [370, 412]],
  },
  "dub-p27-rafael": {
    words: "See you after class!",
    times: [[0, 20], [20, 32], [32, 52], [52, 80]],
  },
  "dub-p28-duet": {
    words: "See you!",
    times: [[0, 22], [22, 50]],
  },
  "dub-p28-intro": {
    words: "Ana e Leo acenam juntos. Eles ainda vão se ver hoje.",
    times: [[0, 28], [28, 44], [44, 68], [68, 120], [120, 172], [228, 244], [244, 274], [274, 302], [302, 324], [324, 340], [340, 374]],
  },
  "dub-p29-intro": {
    words: "Rafael volta pra aula com o gibi.",
    times: [[0, 42], [42, 80], [80, 132], [132, 150], [150, 172], [172, 184], [184, 220]],
  },
  "dub-p30-come": {
    words: "Come play with us.",
    times: [[0, 12], [12, 38], [38, 56], [56, 96]],
  },
  "dub-p30-come-setup": {
    words: "Rafael chama Ana pra jogar com eles.",
    times: [[0, 46], [46, 84], [84, 126], [126, 152], [152, 178], [178, 210], [210, 242]],
  },
  "dub-p30-intro": {
    words: "Depois da aula, Rafael, Ana e Léo se encontram na quadra pra jogar basquete.",
    times: [[0, 32], [32, 56], [56, 94], [122, 160], [208, 234], [234, 258], [258, 282], [282, 308], [308, 352], [352, 366], [366, 418], [418, 434], [434, 460], [460, 526]],
  },
  "dub-p30-leave": {
    words: "I have to leave now.",
    times: [[0, 16], [16, 28], [28, 44], [44, 64], [64, 92]],
  },
  "dub-p30-leave-setup": {
    words: "Depois da última cesta, Rafael olha o relógio. É hora de pegar o ônibus.",
    times: [[0, 32], [32, 56], [56, 86], [86, 160], [180, 204], [204, 232], [232, 246], [246, 310], [332, 362], [362, 378], [378, 394], [394, 416], [416, 438], [438, 486]],
  },
  "dub-p30-stay": {
    words: "I can stay for one more game.",
    times: [[0, 12], [12, 24], [24, 46], [46, 66], [66, 96], [96, 118], [118, 144]],
  },
  "dub-p30-stay-setup": {
    words: "A partida acaba. Rafael ainda tem tempo pra mais uma.",
    times: [[0, 12], [12, 74], [74, 118], [146, 182], [182, 212], [212, 234], [234, 274], [274, 292], [292, 318], [318, 344]],
  },
  "dub-p31-come": {
    words: "Come here!",
    times: [[0, 20], [20, 54]],
  },
  "dub-p31-come-note": {
    words: "Ana usa “come” porque quer que Rafael vá até onde ela está.",
    times: [[0, 26], [26, 62], [62, 108], [108, 166], [166, 198], [198, 216], [216, 244], [244, 298], [298, 332], [332, 360], [360, 372], [372, 412]],
  },
  "dub-p31-intro": {
    words: "Quando Ana diz, come here, ela chama alguém pra perto. Na quadra, veja o que muda quando ela usa stay, ou leave.",
    times: [[0, 20], [20, 52], [52, 86], [134, 138], [138, 184], [230, 244], [244, 278], [278, 314], [314, 334], [334, 386], [430, 440], [440, 498], [522, 540], [540, 550], [550, 560], [560, 602], [602, 624], [624, 644], [644, 674], [674, 722], [772, 780], [780, 828]],
  },
  "dub-p31-leave": {
    words: "I need to leave.",
    times: [[0, 24], [24, 34], [34, 54], [54, 78]],
  },
  "dub-p31-leave-note": {
    words: "Ana usa “leave” porque vai sair da quadra, enquanto Rafael e Léo ficam.",
    times: [[0, 30], [30, 62], [62, 102], [102, 160], [160, 184], [184, 222], [222, 240], [240, 296], [296, 346], [346, 394], [394, 434], [434, 450], [450, 516]],
  },
  "dub-p31-stay": {
    words: "Stay with us.",
    times: [[0, 30], [30, 54], [54, 98]],
  },
  "dub-p31-stay-note": {
    words: "Ana usa “stay” pra pedir que Léo continue ali com os dois.",
    times: [[0, 28], [28, 64], [64, 136], [136, 170], [170, 196], [196, 222], [222, 242], [242, 286], [286, 332], [332, 352], [352, 370], [370, 394]],
  },
  "dub-p32-ana": {
    words: "Come with us.",
    times: [[0, 20], [20, 42], [42, 88]],
  },
  "dub-p32-intro": {
    words: "Imagine outras situações na quadra.",
    times: [[0, 40], [40, 100], [100, 154], [154, 186], [186, 240]],
  },
  "dub-p32-prompt": {
    words: "Ana e Léo vão jogar na outra cesta. Como Ana convida Rafael pra ir junto?",
    times: [[0, 28], [28, 42], [42, 68], [68, 96], [96, 126], [126, 146], [146, 174], [174, 246], [260, 300], [300, 332], [332, 380], [380, 420], [420, 450], [450, 468], [468, 494]],
  },
  "dub-p33-leo": {
    words: "I can stay here.",
    times: [[0, 22], [22, 34], [34, 56], [56, 86]],
  },
  "dub-p33-prompt": {
    words: "Ana e Rafael vão buscar água. Léo fica na quadra com a bola. Complete a fala dele.",
    times: [[0, 28], [28, 44], [44, 80], [80, 118], [118, 150], [150, 194], [258, 272], [272, 302], [302, 318], [318, 364], [364, 378], [378, 390], [390, 426], [474, 518], [518, 526], [526, 548], [548, 592]],
  },
  "dub-p34-prompt": {
    words: "Rafael deixou o caderno na sala, que já vai fechar. Monte a fala dele antes de sair.",
    times: [[0, 40], [40, 80], [80, 96], [96, 128], [128, 144], [144, 194], [194, 222], [222, 252], [252, 270], [270, 316], [370, 390], [390, 400], [400, 426], [426, 464], [464, 498], [498, 516], [516, 552]],
  },
  "dub-p34-rafael": {
    words: "I need to leave now.",
    times: [[0, 16], [16, 28], [28, 44], [44, 62], [62, 98]],
  },
  "dub-p35-leo": {
    words: "Come here!",
    times: [[0, 20], [20, 54]],
  },
  "dub-p35-prompt": {
    words: "Ana ainda está no portão. Complete o que Léo diz pra chamar ela até a cesta.",
    times: [[0, 32], [32, 78], [78, 108], [108, 120], [120, 174], [224, 276], [276, 280], [280, 294], [294, 312], [312, 344], [344, 376], [376, 416], [416, 436], [436, 456], [456, 470], [470, 518]],
  },
  "dub-p36-complete": {
    words: "Você completou a conversa?",
    times: [[0, 30], [30, 98], [98, 114], [114, 192]],
  },
  "dub-p36-leo": {
    words: "Stay with us.",
    times: [[0, 28], [28, 50], [50, 92]],
  },
  "dub-p36-prompt": {
    words: "Ana já chegou perto do Léo. Rafael pega a mochila. O que Léo diz pra pedir que Rafael fique?",
    times: [[0, 26], [26, 46], [46, 80], [80, 112], [112, 144], [144, 174], [216, 250], [250, 296], [296, 320], [320, 362], [412, 426], [426, 442], [442, 470], [470, 496], [496, 524], [524, 554], [554, 572], [572, 600], [600, 648]],
  },
  "dub-part-five-cover": {
    words: "Antes de voltar pra aula, os três combinam de jogar basquete.",
    times: [[0, 28], [28, 46], [46, 70], [70, 114], [114, 138], [166, 178], [178, 202], [202, 264], [264, 278], [278, 304], [304, 374]],
  },
  "dub-part-four-cover": {
    words: "Rafael descobre de quem é o gibi.",
    times: [[0, 46], [46, 126], [126, 140], [140, 168], [168, 194], [194, 208], [208, 240]],
  },
  "dub-part-three-cover": {
    words: "Léo chega à mesa de Ana e Rafael.",
    times: [[0, 38], [38, 74], [74, 100], [100, 114], [114, 150], [150, 180], [180, 202], [202, 244]],
  },
  "dub-part-two-cover": {
    words: "Ana está com um gibi aberto na mesa.",
    times: [[0, 34], [34, 76], [76, 98], [98, 120], [120, 153], [153, 202], [202, 218], [218, 254]],
  },
  "dub-prologue-arrival": {
    words: "Rafael abre a porta.",
    times: [[0, 52], [52, 89], [89, 108], [108, 182]],
  },
  "dub-prologue-cafeteria": {
    words: "I made it to the cafeteria.",
    times: [[0, 12], [12, 28], [28, 40], [40, 52], [52, 62], [62, 110]],
  },
  "dub-prologue-finish": {
    words: "Na história, você monta as falas do Rafael.",
    times: [[0, 18], [18, 72], [102, 122], [122, 168], [168, 186], [186, 222], [222, 236], [236, 278]],
  },
  "dub-prologue-hi": {
    words: "Hi",
    times: [[0, 22]],
  },
  "dub-prologue-hi-there": {
    words: "Hi there.",
    times: [[0, 20], [20, 44]],
  },
  "dub-prologue-read": {
    words: "Leia a frase em inglês e veja a tradução logo abaixo.",
    times: [[0, 34], [34, 48], [48, 74], [74, 98], [98, 154], [154, 176], [176, 202], [202, 216], [216, 258], [258, 286], [286, 352]],
  },
  "dub-prologue-second-word": {
    words: "Agora arraste a segunda palavra.",
    times: [[0, 48], [70, 118], [118, 122], [122, 162], [162, 222]],
  },
  "tutorial-door-en": {
    words: "The door is still closed.",
    times: [[0, 16], [16, 44], [44, 66], [66, 94], [94, 138]],
  },
  "tutorial-lookup": {
    words: "Na portaria, perguntam se o crachá é seu. Toque na palavra em inglês para ver a tradução.",
    times: [[0, 14], [14, 70], [70, 152], [152, 170], [170, 178], [178, 218], [218, 230], [230, 266], [320, 344], [344, 356], [356, 386], [386, 412], [412, 462], [462, 482], [482, 502], [502, 516], [516, 562]],
  },
  "tutorial-place": {
    words: "Um colega acena. Você dá um oi. Clique e arraste a primeira palavra até o balão.",
    times: [[0, 14], [14, 58], [58, 112], [152, 178], [178, 204], [204, 222], [222, 252], [302, 338], [338, 368], [368, 422], [422, 426], [426, 454], [454, 524], [524, 566], [566, 580], [580, 622]],
  },
  "tutorial-there": {
    words: "There!",
    times: [[0, 30]],
  },
  "tutorial-yes": {
    words: "Yes!",
    times: [[0, 26]],
  },
};
