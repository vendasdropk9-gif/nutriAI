import { CulinaryChallenge, UserProfile } from '../types';

export const DEFAULT_CULINARY_CHALLENGES: CulinaryChallenge[] = [
  {
    id: 'desafio-sem-carne-processada',
    title: 'Semana Sem Carne Processada',
    period: 'weekly',
    totalDays: 7,
    category: 'Zero Processados',
    tagline: 'Elimine presuntos, salsichas e embutidos; descubra proteínas limpas, saborosas e naturais.',
    description: 'Um desafio de 7 dias criado para desintoxicar seu corpo dos conservantes químicos, nitritos e sódio excessivo das carnes embutidas. Aprenda a preparar substituições práticas, proteicas e deliciosas com cogumelos, ovos caipiras, leguminosas e carnes brancas marinadas.',
    goal: 'Passar 7 dias sem consumir nenhum tipo de embutido ou carne ultraprocessada.',
    badgeName: 'Mestre Proteína Limpa',
    badgeIcon: '🥩✨',
    rewardPoints: 350,
    dietarySuitability: ['Geral', 'Sem glúten', 'Sem lactose', 'Low carb', 'Hipertensão'],
    recipes: [
      {
        id: 'rec-clean-1',
        name: 'Omelete Cremosa de Cogumelos Paris e Espinafre',
        description: 'Substituto perfeito para o presunto matinal: ovos frescos com cogumelos salteados no azeite, alho e folhas tenras de espinafre.',
        prepTime: '12 min',
        calories: 240,
        macros: { protein: 18, carbs: 4, fat: 16 },
        ingredients: [
          '3 ovos caipiras',
          '1 xícara de cogumelos Paris frescos fatiados',
          '1 xícara de espinafre fresco picado',
          '1 dente de alho picado',
          '1 colher de chá de azeite de oliva extra virgem',
          'Páprica defumada, sal marinho e pimenta-do-reino a gosto'
        ],
        instructions: [
          'Aqueça o azeite em frigideira antiaderente e doure o alho levemente.',
          'Adicione os cogumelos e refogue por 3 minutos até dourarem; junte o espinafre até murchar.',
          'Bata os ovos com uma pitada de sal, páprica e pimenta.',
          'Despeje sobre os cogumelos em fogo baixo, tampe e deixe cozinhar até firmar mantendo o centro cremoso.'
        ],
        tips: 'A páprica defumada confere o sabor rústico e aromático que substitui o bacon sem nenhum aditivo.',
        dietTags: ['Sem glúten', 'Sem lactose', 'Vegetariano', 'Low carb', 'Hipertensão'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&q=80&w=600'
      },
      {
        id: 'rec-clean-2',
        name: 'Hambúrguer Artesanal de Grão-de-Bico e Ervas',
        description: 'Hambúrguer caseiro suculento e dourado, feito com grão-de-bico, aveia e especiarias frescas.',
        prepTime: '25 min',
        calories: 310,
        macros: { protein: 14, carbs: 42, fat: 8 },
        ingredients: [
          '2 xícaras de grão-de-bico cozido e escorrido',
          '1/2 cebola roxa bem picada',
          '2 dentes de alho amassados',
          '3 colheres de sopa de farelo de aveia (ou farinha de grão-de-bico)',
          '1 colher de chá de cominho em pó',
          '1 colher de sopa de salsinha e cebolinha picadas',
          '1 colher de sopa de azeite'
        ],
        instructions: [
          'Amasse o grão-de-bico em uma tigela com um garfo até obter uma pasta rústica.',
          'Misture a cebola, alho, cominho, sal, azeite e as ervas frescas.',
          'Adicione o farelo de aveia aos poucos até dar o ponto de moldar.',
          'Molde 4 hambúrgueres e doure em frigideira quente untada com azeite por 4 minutos de cada lado.'
        ],
        tips: 'Rico em fibras solúveis que promovem saciedade prolongada e controlam a glicemia.',
        dietTags: ['Vegano', 'Vegetariano', 'Sem lactose', 'Sem glúten'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1520072959219-c595dc870360?auto=format&fit=crop&q=80&w=600'
      },
      {
        id: 'rec-clean-3',
        name: 'Tigela de Quinoa com Frango Desfiado na Cúrcuma e Abacate',
        description: 'Almoço nutritivo com peito de frango cozido e desfiado temperado com cúrcuma, servido com quinoa e fatias de abacate.',
        prepTime: '20 min',
        calories: 390,
        macros: { protein: 32, carbs: 36, fat: 12 },
        ingredients: [
          '150g de peito de frango cozido e desfiado',
          '1 xícara de quinoa cozida',
          '1/2 abacate maduro em fatias',
          '1 xícara de tomatinhos-cereja cortados ao meio',
          '1 colher de café de cúrcuma em pó (açafrão-da-terra)',
          'Suco de 1/2 limão e 1 colher de sopa de azeite'
        ],
        instructions: [
          'Aqueça uma frigideira com um fio de azeite e salteie o frango desfiado com cúrcuma e sal marinho.',
          'Em uma tigela bonita, monte a base com a quinoa cozida.',
          'Disponha o frango temperado, as fatias de abacate e os tomatinhos.',
          'Regue com suco de limão e azeite extra virgem.'
        ],
        tips: 'A cúrcuma tem ação anti-inflamatória potente potencializada pela gordura boa do abacate.',
        dietTags: ['Sem glúten', 'Sem lactose', 'Ganho de massa', 'Hipertensão'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=600'
      },
      {
        id: 'rec-clean-4',
        name: 'Rolinho de Folhas de Couve com Tofu Grelhado e Limão com Pimenta',
        description: 'Rolinho 100% natural utilizando folhas frescas de couve manteiga recheadas com tofu crocante e cenoura ralada.',
        prepTime: '15 min',
        calories: 190,
        macros: { protein: 15, carbs: 8, fat: 9 },
        ingredients: [
          '2 folhas grandes de couve manteiga higienizadas',
          '150g de tofu firme cortado em tiras',
          '1 colher de chá de lemon pepper sem sal',
          '1 cenoura média ralada',
          '1/2 pepino japonês em tiras finas',
          '1 colher de sopa de molho tahine com gotas de limão'
        ],
        instructions: [
          'Tempere as tiras de tofu com lemon pepper, azeite e uma pitada de sal.',
          'Grelhe o tofu em frigideira quente até dourar todos os lados.',
          'Mergulhe as folhas de couve por 15 segundos em água fervente para amaciar o talo (ou retire a parte mais grossa).',
          'Distribua o tofu, a cenoura e o pepino sobre a folha, regue com o tahine e enrole firmemente como um burrito.'
        ],
        tips: 'Excelente opção de lanche da tarde ou jantar leve com alta densidade de cálcio e magnésio.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Low carb', 'Emagrecimento'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1540420773420-3366772f4999?auto=format&fit=crop&q=80&w=600'
      }
    ],
    tips: [
      {
        title: 'Troca inteligente no café da manhã',
        content: 'Substitua peito de peru ou presunto por ovos caipiras mexidos, homus de grão-de-bico ou tofu marinado com páprica.',
        category: 'substituição'
      },
      {
        title: 'Como dar sabor defumado sem nitritos',
        content: 'Use páprica defumada, cominho tostado na panela e algumas gotas de fumaça líquida pura nos seus cogumelos e feijões.',
        category: 'técnica'
      },
      {
        title: 'Proteína limpa pronta na geladeira',
        content: 'Cozinhe 500g de peito de frango com ervas ou 2 xícaras de lentilha no domingo e guarde em potes de vidro para a semana inteira.',
        category: 'organização'
      },
      {
        title: 'Por que eliminar embutidos?',
        content: 'Carnes ultraprocessadas contêm nitratos e excesso de sódio associados a picos pressóricos e inflamação celular.',
        category: 'nutrição'
      }
    ],
    dailyMissions: [
      { day: 1, title: 'Check-in da Geladeira', description: 'Identifique embutidos na sua geladeira e separe alternativas naturais (ovos, queijo branco, sementes).', completed: false },
      { day: 2, title: 'Café da Manhã Livre de Embutidos', description: 'Prepare uma refeição matinal rica em proteínas limpas (ex: Omelete de Cogumelos).', targetRecipeName: 'Omelete Cremosa de Cogumelos Paris e Espinafre', completed: false },
      { day: 3, title: 'Almoço com Proteína Vegetal ou Branca', description: 'Experimente o Hambúrguer Artesanal ou Frango na Cúrcuma no almoço.', targetRecipeName: 'Hambúrguer Artesanal de Grão-de-Bico e Ervas', completed: false },
      { day: 4, title: 'Lanche Rápido Sem Frios', description: 'Substitua o sanduíche com presunto por wrap verde ou frutas com sementes de abóbora.', completed: false },
      { day: 5, title: 'Jantar Leve e Revitalizante', description: 'Prepare o Rolinho de Couve com Tofu ou a Tigela de Quinoa.', targetRecipeName: 'Rolinho de Folhas de Couve com Tofu Grelhado e Limão com Pimenta', completed: false },
      { day: 6, title: 'Exploração de Novos Temperos', description: 'Use páprica defumada, orégano fresco e azeite para criar sabores intensos e naturais.', completed: false },
      { day: 7, title: 'Vitória Sem Processados!', description: 'Complete 7 dias inteiros sem carnes embutidas e sinta a redução de retenção líquida e inchaço.', completed: false }
    ]
  },
  {
    id: 'desafio-vegetais-de-raiz',
    title: 'Descubra Vegetais de Raiz & Tubérculos',
    period: 'weekly',
    totalDays: 7,
    category: 'Vegetais & Fibras',
    tagline: 'Mergulhe nos sabores terrosos e fitoquímicos da mandioquinha, beterraba, inhame, cenoura e batata-doce.',
    description: 'Um desafio vibrante para transformar a forma como você consome tubérculos e raízes. Ricas em amido resistente prebiótico, minerais e betacaroteno, as raízes proporcionam energia estável, digestão equilibrada e pratos surpreendentemente coloridos.',
    goal: 'Consumir pelo menos 4 variedades diferentes de raízes ou tubérculos ao longo da semana.',
    badgeName: 'Explorador da Terra',
    badgeIcon: '🍠🥕',
    rewardPoints: 350,
    dietarySuitability: ['Vegano', 'Vegetariano', 'Sem glúten', 'Sem lactose', 'Geral'],
    recipes: [
      {
        id: 'rec-raiz-1',
        name: 'Creme Aveludado de Mandioquinha com Gengibre e Castanhas',
        description: 'Sopa aveludada reconfortante de batata-baroa aromatizada com gengibre fresco ralado e lâminas crocantes de castanha-do-pará.',
        prepTime: '20 min',
        calories: 220,
        macros: { protein: 4, carbs: 32, fat: 8 },
        ingredients: [
          '400g de mandioquinha (batata-baroa) descascada e picada',
          '1 colher de chá de gengibre fresco ralado',
          '1/2 cebola média picadinha',
          '1 colher de sopa de azeite de oliva',
          '500ml de caldo caseiro de legumes ou água',
          '3 castanhas-do-pará laminadas para finalizar',
          'Cebolinha fresca e sal a gosto'
        ],
        instructions: [
          'Refogue a cebola e o gengibre no azeite até murcharem suavemente.',
          'Adicione a mandioquinha picada e o caldo quente. Cozinhe por 12 minutos até amaciar.',
          'Bata no liquidificador ou mixer até obter textura sedosa.',
          'Ajuste o sal e sirva decorado com lâminas de castanha-do-pará e cebolinha.'
        ],
        tips: 'O gengibre equilibra o dulçor natural da mandioquinha e acelera a digestão.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Vegetariano'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&q=80&w=600'
      },
      {
        id: 'rec-raiz-2',
        name: 'Lâminas Crocantes de Beterraba e Batata-Doce ao Alecrim',
        description: 'Snack crocante e assado no forno com azeite, flor de sal e alecrim fresco da horta.',
        prepTime: '25 min',
        calories: 160,
        macros: { protein: 3, carbs: 28, fat: 5 },
        ingredients: [
          '1 beterraba grande cortada em fatias ultrafinas no mandolim',
          '1 batata-doce média cortada em fatias ultrafinas',
          '1 colher de sopa de azeite de oliva extra virgem',
          '1 colher de chá de alecrim fresco picado',
          'Flor de sal e pimenta-do-reino moída a gosto'
        ],
        instructions: [
          'Seque bem as fatias de beterraba e batata-doce com papel toalha.',
          'Em uma tigela, envolva as fatias delicadamente com o azeite e alecrim.',
          'Distribua em assadeira com papel manteiga sem sobrepor as fatias.',
          'Asse em forno pré-aquecido a 180°C por 18-22 minutos até ficarem sequinhas e crocantes. Salpique flor de sal.'
        ],
        tips: 'A beterraba é rica em óxido nítrico natural, que melhora a circulação e oxigenação muscular.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Snack saudável'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1566478989037-eec170784d0b?auto=format&fit=crop&q=80&w=600'
      },
      {
        id: 'rec-raiz-3',
        name: 'Inhame Dourado Assado com Ervas Finas e Alho Confit',
        description: 'Cubos de inhame macios por dentro e dourados por fora, perfumados com tomilho e dentes de alho assados com casca.',
        prepTime: '30 min',
        calories: 210,
        macros: { protein: 3, carbs: 38, fat: 5 },
        ingredients: [
          '500g de inhame descascado e cortado em cubos médios',
          '4 dentes de alho inteiros com casca',
          '1 ramo de tomilho e 1 de orégano fresco',
          '1 colher de sopa de azeite de oliva',
          'Sal marinho e cúrcuma em pó a gosto'
        ],
        instructions: [
          'Cozinhe os cubos de inhame em água fervente com sal por 6 minutos (apenas para pré-cozinhar) e escorra bem.',
          'Coloque em uma assadeira, junte os dentes de alho, as ervas, cúrcuma e regue com azeite.',
          'Asse a 200°C por 20 minutos mexendo na metade do tempo até dourar.'
        ],
        tips: 'O inhame é um dos tubérculos mais indicados para fortalecimento imunológico e saúde da mulher.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Vegetariano'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?auto=format&fit=crop&q=80&w=600'
      },
      {
        id: 'rec-raiz-4',
        name: 'Salada Quente de Cenouras Assadas com Laranja e Nozes',
        description: 'Cenouras inteiras assadas até caramelizarem, servidas com raspas de laranja, folhas de rúcula e nozes tostadas.',
        prepTime: '25 min',
        calories: 180,
        macros: { protein: 4, carbs: 22, fat: 9 },
        ingredients: [
          '4 cenouras médias cortadas em metades longitudinais',
          'Suco e raspas de 1/2 laranja',
          '2 colheres de sopa de nozes picadas tostadas',
          '1 xícara de folhas de rúcula',
          '1 colher de sobremesa de azeite e sal a gosto'
        ],
        instructions: [
          'Disponha as cenouras na assadeira, regue com azeite, suco de laranja e sal.',
          'Asse a 200°C por 20 minutos até ficarem macias com pontas douradas.',
          'Sirva sobre a cama de rúcula fresca e finalize com as nozes e raspas de laranja.'
        ],
        tips: 'O calor do forno quebra as paredes celulares da cenoura, triplicando a absorção de betacaroteno.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Vegetariano', 'Emagrecimento'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1447175008436-054170c2e979?auto=format&fit=crop&q=80&w=600'
      }
    ],
    tips: [
      {
        title: 'Cozimento para digestão máxima',
        content: 'Cozinhar raízes e deixar esfriar na geladeira antes de reaquecer cria amido resistente que age como fibra prebiótica pura.',
        category: 'nutrição'
      },
      {
        title: 'Inhame como espessante mágico',
        content: 'Bata 1 inhame cozido no liquidificador para deixar molhos, sopas e cremes aveludados sem glúten e sem lactose.',
        category: 'técnica'
      },
      {
        title: 'Aproveitamento integral',
        content: 'As folhas da beterraba e da cenoura podem ser refogadas como couve ou adicionadas a sucos verdes ricos em ferro.',
        category: 'organização'
      }
    ],
    dailyMissions: [
      { day: 1, title: 'Dia da Mandioquinha', description: 'Prepare uma receita com mandioquinha ou batata-baroa (ex: Creme Aveludado).', targetRecipeName: 'Creme Aveludado de Mandioquinha com Gengibre e Castanhas', completed: false },
      { day: 2, title: 'Dia da Beterraba', description: 'Experimente beterraba assada ou lâminas crocantes no forno.', targetRecipeName: 'Lâminas Crocantes de Beterraba e Batata-Doce ao Alecrim', completed: false },
      { day: 3, title: 'Dia da Batata-Doce', description: 'Inclua batata-doce roxa ou alaranjada no almoço como carboidrato de baixo índice glicêmico.', completed: false },
      { day: 4, title: 'Dia do Inhame Poderoso', description: 'Cozinhe inhame com ervas finas ou use como base cremosa para seu almoço.', targetRecipeName: 'Inhame Dourado Assado com Ervas Finas e Alho Confit', completed: false },
      { day: 5, title: 'Dia da Cenoura Caramelizada', description: 'Prepare as cenouras assadas com laranja e nozes para o jantar.', targetRecipeName: 'Salada Quente de Cenouras Assadas com Laranja e Nozes', completed: false },
      { day: 6, title: 'Combinação de Duas Raízes', description: 'Faça um purê ou assado combinando duas raízes diferentes no mesmo prato.', completed: false },
      { day: 7, title: 'Banquete dos Tubérculos', description: 'Comemore 7 dias de variedade e anote qual vegetal de raiz foi sua maior surpresa.', completed: false }
    ]
  },
  {
    id: 'desafio-mes-das-fibras',
    title: 'Mês das Fibras & Super Leguminosas',
    period: 'monthly',
    totalDays: 30,
    category: 'Saúde Intestinal',
    tagline: '30 dias elevando suas fibras diárias com feijões coloridos, lentilhas, grão-de-bico, sementes e aveia.',
    description: 'Um desafio mensal completo para restaurar sua saúde metabólica e intestinal. Aprenda a cozinhar leguminosas sem causar gases através do método correto de remolho e incorpore 30g+ de fibras diárias de forma saborosa e descomplicada.',
    goal: 'Atingir a meta de fibras em 25 dos 30 dias com leguminosas e cereais integrais.',
    badgeName: 'Guardião da Microbiota',
    badgeIcon: '🌾✨',
    rewardPoints: 1000,
    dietarySuitability: ['Vegano', 'Vegetariano', 'Sem glúten', 'Sem lactose', 'Diabetes'],
    recipes: [
      {
        id: 'rec-fibras-1',
        name: 'Creme de Lentilha Vermelha com Leite de Coco',
        description: 'Prato aromático indiano com lentilhas vermelhas que cozinham em 15 minutos, perfumadas com gengibre, cominho e coentro.',
        prepTime: '20 min',
        calories: 280,
        macros: { protein: 16, carbs: 38, fat: 6 },
        ingredients: [
          '1 xícara de lentilha vermelha lavada',
          '1/2 xícara de leite de coco leve',
          '1 colher de sobremesa de curry ou garam masala',
          '1 dente de alho ralado e 1 pedaço pequeno de gengibre',
          '1 tomate picado sem sementes',
          'Folhas de coentro fresco e sal a gosto'
        ],
        instructions: [
          'Refogue o alho, gengibre e o curry em 1 colher de azeite até liberar aroma.',
          'Junte o tomate, a lentilha vermelha e 2 xícaras de água.',
          'Cozinhe em fogo médio por 12 minutos até a lentilha desmanchar.',
          'Acrescente o leite de coco, acerte o sal e finalize com coentro fresco.'
        ],
        tips: 'A lentilha vermelha é de facílima digestão e não necessita de remolho longo.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Vegetariano'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&q=80&w=600'
      },
      {
        id: 'rec-fibras-2',
        name: 'Salada Refrescante de Feijão Fradinho com Vinagrete de Manga',
        description: 'Combinação perfeita e tropical de feijão fradinho al dente com cubinhos de manga, pimentão amarelo e cebola roxa.',
        prepTime: '15 min',
        calories: 230,
        macros: { protein: 11, carbs: 39, fat: 3 },
        ingredients: [
          '1 xícara e meia de feijão fradinho cozido e frio',
          '1/2 manga madura e firme cortada em cubos',
          '1/2 cebola roxa bem picada',
          '1/2 pimentão amarelo em cubinhos',
          'Suco de 1 limão tahiti e 1 colher de azeite',
          'Cheiro-verde picadinho e sal a gosto'
        ],
        instructions: [
          'Em uma saladeira, misture o feijão fradinho escorrido e frio com a manga, cebola e pimentão.',
          'Em um pote pequeno, emulsione o suco de limão, azeite e sal.',
          'Despeje sobre o feijão, misture bem e deixe na geladeira por 10 minutos antes de servir.'
        ],
        tips: 'Excelente fonte de amido resistente, zinco e magnésio para dias quentes.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Vegetariano'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?auto=format&fit=crop&q=80&w=600'
      }
    ],
    tips: [
      {
        title: 'O segredo do remolho sem gases',
        content: 'Deixe feijões e grão-de-bico de molho por 12 a 24 horas em água com algumas gotas de limão, trocando a água 2 a 3 vezes antes de cozinhar.',
        category: 'técnica'
      },
      {
        title: 'Louro e cominho na panela de pressão',
        content: 'Cozinhe suas leguminosas sempre com folhas de louro e uma pitada de cominho para neutralizar os oligossacarídeos fermentáveis.',
        category: 'substituição'
      }
    ],
    dailyMissions: [
      { day: 1, title: 'Início da Jornada das Fibras', description: 'Adicione 1 colher de semente de chia ou linhaça ao seu café da manhã.', completed: false },
      { day: 7, title: 'Semana 1 Concluída', description: 'Consuma leguminosas em 5 dos 7 primeiros dias.', completed: false },
      { day: 15, title: 'Metade do Mês: Microbiota Fortalecida', description: 'Prepare o Creme de Lentilha Vermelha para o jantar.', targetRecipeName: 'Creme de Lentilha Vermelha com Leite de Coco', completed: false },
      { day: 21, title: 'Semana 3: Variedade Máxima', description: 'Experimente uma leguminosa que você não comia há mais de 1 mês.', completed: false },
      { day: 30, title: 'Consagração do Mestre das Fibras!', description: 'Celebre 30 dias de saúde intestinal e ganhe sua medalha de ouro!', completed: false }
    ]
  },
  {
    id: 'desafio-zero-acucar-refinado',
    title: 'Semana Zero Açúcar Refinado',
    period: 'weekly',
    totalDays: 7,
    category: 'Desintoxicação e Glicemia',
    tagline: '7 dias desligando a compulsão por doces e redescobrindo o dulçor das frutas, canela e cacau 100%.',
    description: 'Desafio focado em estabilizar os níveis de insulina e recuperar a sensibilidade das suas papilas gustativas. Elimine açúcar branco, xaropes e refrigerantes usando sobremesas funcionais baseadas em frutas maduras e especiarias.',
    goal: '7 dias consecutivos sem nenhum açúcar refinado ou adoçante artificial.',
    badgeName: 'Doçura Natural',
    badgeIcon: '🍓🍫',
    rewardPoints: 400,
    dietarySuitability: ['Diabetes', 'Vegetariano', 'Sem glúten', 'Sem lactose', 'Geral'],
    recipes: [
      {
        id: 'rec-doce-1',
        name: 'Mousse Aveludada de Cacau 100% com Abacate e Canela',
        description: 'Sobremesa cremosa e rica em gorduras nobres que sacia o desejo por doce sem levar 1 grama sequer de açúcar refinado.',
        prepTime: '10 min',
        calories: 195,
        macros: { protein: 4, carbs: 14, fat: 15 },
        ingredients: [
          '1 abacate maduro pequeno',
          '3 colheres de sopa de cacau em pó 100%',
          '2 tâmaras sem caroço hidratadas em água morna (ou 1 banana bem madura)',
          '1/2 colher de café de canela em pó',
          '1 pitadinha de sal marinho para realçar o chocolate'
        ],
        instructions: [
          'Coloque a polpa do abacate, o cacau, as tâmaras e a canela no processador ou mixer.',
          'Bata em potência alta até formar um creme denso e sedoso.',
          'Leve à geladeira por 30 minutos e sirva com nibs de cacau ou morango fresco.'
        ],
        tips: 'O magnésio do cacau puro diminui a ansiedade e estabiliza o humor.',
        dietTags: ['Vegano', 'Sem glúten', 'Sem lactose', 'Diabetes'],
        difficulty: 'Fácil',
        imageUrl: 'https://images.unsplash.com/photo-1541781774459-bb2af2f05b55?auto=format&fit=crop&q=80&w=600'
      }
    ],
    tips: [
      {
        title: 'Canela como aliada da insulina',
        content: 'A canela do Ceilão ajuda a sensibilizar os receptores de insulina e ameniza o pico de glicose pós-prandial.',
        category: 'nutrição'
      },
      {
        title: 'Como matar a vontade súbita de doce',
        content: 'Tome um copo de água morna com limão ou coma 2 quadradinhos de chocolate 85% cacau com algumas castanhas.',
        category: 'técnica'
      }
    ],
    dailyMissions: [
      { day: 1, title: 'Banir o Açúcar do Café', description: 'Aprecie o café puro ou aromatizado com canela em pó.', completed: false },
      { day: 2, title: 'Fruta no Lugar da Sobremesa', description: 'Consuma morangos, maçã com canela ou abacaxi com hortelã após o almoço.', completed: false },
      { day: 3, title: 'Sobremesa Mágica de Cacau', description: 'Prepare a Mousse de Cacau com Abacate.', targetRecipeName: 'Mousse Aveludada de Cacau 100% com Abacate e Canela', completed: false },
      { day: 4, title: 'Leitura de Rótulos', description: 'Verifique se há maltodextrina, xarope de milho ou sacarose oculta nos seus produtos.', completed: false },
      { day: 5, title: 'Lanche com Oleaginosas', description: 'Substitua biscoitos por mix de castanhas com sementes.', completed: false },
      { day: 6, title: 'Paladar Renovado', description: 'Note como frutas simples agora parecem naturalmente muito mais doces.', completed: false },
      { day: 7, title: 'Vitória Sem Açúcar!', description: 'Conclua a semana com energia constante e sem quedas de disposição.', completed: false }
    ]
  }
];

const EN_TAG_MAP: Record<string, string> = {
  'Geral': 'General',
  'Sem glúten': 'Gluten-free',
  'Sem lactose': 'Lactose-free',
  'Low carb': 'Low carb',
  'Hipertensão': 'Hypertension',
  'Vegetariano': 'Vegetarian',
  'Vegano': 'Vegan',
  'Ganho de massa': 'Muscle gain',
  'Emagrecimento': 'Weight loss',
  'Diabetes': 'Diabetes',
  'Snack saudável': 'Healthy snack',
};

const EN_DIFFICULTY_MAP: Record<string, string> = {
  'Fácil': 'Easy',
  'Médio': 'Medium',
  'Difícil': 'Hard',
};

const EN_TIP_CATEGORY_MAP: Record<string, string> = {
  'substituição': 'swap',
  'técnica': 'technique',
  'organização': 'prep',
  'nutrição': 'nutrition',
};

interface EnChallengeTranslation {
  title: string;
  category: string;
  tagline: string;
  description: string;
  goal: string;
  badgeName: string;
  recipes: Record<
    string,
    {
      name: string;
      description: string;
      ingredients: string[];
      instructions: string[];
      tips: string;
    }
  >;
  tips: Array<{ title: string; content: string }>;
  dailyMissions: Record<
    number,
    { title: string; description: string; targetRecipeName?: string }
  >;
}

const EN_CULINARY_CHALLENGES: Record<string, EnChallengeTranslation> = {
  'desafio-sem-carne-processada': {
    title: 'Processed-Meat-Free Week',
    category: 'Zero Processed',
    tagline: 'Skip ham, sausages, and deli meats; discover clean, tasty, natural proteins.',
    description: 'A 7-day challenge designed to give your body a break from chemical preservatives, nitrites, and excess sodium in cured meats. Learn practical, high-protein, delicious swaps with mushrooms, farm eggs, legumes, and marinated lean poultry.',
    goal: 'Go 7 days without consuming any cured or ultra-processed meat.',
    badgeName: 'Clean Protein Master',
    recipes: {
      'rec-clean-1': {
        name: 'Creamy Button Mushroom & Spinach Omelette',
        description: 'The perfect swap for morning ham: fresh eggs with olive-oil sautéed mushrooms, garlic, and tender spinach leaves.',
        ingredients: [
          '3 pasture-raised eggs',
          '1 cup sliced fresh button mushrooms',
          '1 cup chopped fresh spinach',
          '1 clove minced garlic',
          '1 tsp extra-virgin olive oil',
          'Smoked paprika, sea salt, and black pepper to taste',
        ],
        instructions: [
          'Heat the olive oil in a non-stick skillet and lightly sauté the garlic.',
          'Add the mushrooms and sauté for 3 minutes until golden; add spinach until wilted.',
          'Whisk the eggs with a pinch of salt, smoked paprika, and black pepper.',
          'Pour over the mushrooms on low heat, cover, and cook until set with a creamy center.',
        ],
        tips: 'Smoked paprika delivers that savory, smoky flavor that replaces bacon without any additives.',
      },
      'rec-clean-2': {
        name: 'Artisan Chickpea & Herb Burger',
        description: 'Juicy, golden homemade patty made with chickpeas, oats, and fresh herbs.',
        ingredients: [
          '2 cups cooked and drained chickpeas',
          '1/2 red onion, finely diced',
          '2 cloves minced garlic',
          '3 tbsp oat bran (or chickpea flour)',
          '1 tsp ground cumin',
          '1 tbsp chopped parsley and chives',
          '1 tbsp olive oil',
        ],
        instructions: [
          'Mash the chickpeas in a bowl with a fork until a rustic paste forms.',
          'Mix in the onion, garlic, cumin, salt, olive oil, and fresh herbs.',
          'Add oat bran gradually until the mixture holds its shape.',
          'Form 4 patties and sear in a hot greased skillet for 4 minutes per side.',
        ],
        tips: 'Rich in soluble fiber to promote lasting fullness and support blood sugar balance.',
      },
      'rec-clean-3': {
        name: 'Turmeric Shredded Chicken & Avocado Quinoa Bowl',
        description: 'Nourishing lunch with shredded chicken breast seasoned with turmeric, served over quinoa and avocado slices.',
        ingredients: [
          '150g cooked, shredded chicken breast',
          '1 cup cooked quinoa',
          '1/2 ripe avocado, sliced',
          '1 cup cherry tomatoes, halved',
          '1/2 tsp ground turmeric',
          'Juice of 1/2 lemon and 1 tbsp olive oil',
        ],
        instructions: [
          'Warm a skillet with a drizzle of olive oil and sauté the shredded chicken with turmeric and sea salt.',
          'Build your bowl with the cooked quinoa as the base.',
          'Top with the seasoned chicken, avocado slices, and cherry tomatoes.',
          'Finish with lemon juice and extra-virgin olive oil.',
        ],
        tips: 'Turmeric has strong anti-inflammatory properties boosted by the healthy fats in avocado.',
      },
      'rec-clean-4': {
        name: 'Collard Leaf Wrap with Lemon Pepper Grilled Tofu',
        description: '100% natural wrap using fresh collard greens stuffed with crispy tofu and grated carrot.',
        ingredients: [
          '2 large washed collard green leaves',
          '150g firm tofu, cut into strips',
          '1 tsp salt-free lemon pepper',
          '1 medium carrot, grated',
          '1/2 Japanese cucumber, julienned',
          '1 tbsp tahini sauce with a squeeze of lemon',
        ],
        instructions: [
          'Season the tofu strips with lemon pepper, olive oil, and a pinch of salt.',
          'Grill the tofu in a hot skillet until golden on all sides.',
          'Blanch the collard leaves for 15 seconds in boiling water to soften the stem (or trim the thick rib).',
          'Layer tofu, carrot, and cucumber on the leaf, drizzle with tahini, and roll tightly like a burrito.',
        ],
        tips: 'A great afternoon snack or light dinner packed with calcium and magnesium.',
      },
    },
    tips: [
      {
        title: 'Smart breakfast swap',
        content: 'Replace deli turkey or ham with scrambled eggs, chickpea hummus, or paprika-marinated tofu.',
      },
      {
        title: 'Smoky flavor without nitrites',
        content: 'Use smoked paprika, dry-toasted cumin, and a few drops of pure liquid smoke on mushrooms and beans.',
      },
      {
        title: 'Clean protein ready in the fridge',
        content: 'Cook 500g of herb chicken breast or 2 cups of lentils on Sunday and store in glass jars for the week.',
      },
      {
        title: 'Why cut out cured meats?',
        content: 'Ultra-processed meats contain nitrates and excess sodium linked to blood pressure spikes and cellular inflammation.',
      },
    ],
    dailyMissions: {
      1: {
        title: 'Fridge Check-in',
        description: 'Spot any deli meats in your fridge and set aside natural alternatives (eggs, white cheese, seeds).',
      },
      2: {
        title: 'Deli-Free Breakfast',
        description: 'Make a morning meal rich in clean protein (e.g., Mushroom Omelette).',
        targetRecipeName: 'Creamy Button Mushroom & Spinach Omelette',
      },
      3: {
        title: 'Plant or Lean Poultry Lunch',
        description: 'Try the Artisan Chickpea Burger or Turmeric Chicken for lunch.',
        targetRecipeName: 'Artisan Chickpea & Herb Burger',
      },
      4: {
        title: 'Deli-Free Quick Snack',
        description: 'Swap ham sandwiches for a green wrap or fruit with pumpkin seeds.',
      },
      5: {
        title: 'Light, Revitalizing Dinner',
        description: 'Prepare the Collard & Tofu Wrap or Quinoa Bowl.',
        targetRecipeName: 'Collard Leaf Wrap with Lemon Pepper Grilled Tofu',
      },
      6: {
        title: 'Explore New Seasonings',
        description: 'Use smoked paprika, fresh oregano, and olive oil to build bold, natural flavor.',
      },
      7: {
        title: 'Processed-Free Victory!',
        description: 'Complete 7 full days without cured meats and notice less bloating and water retention.',
      },
    },
  },
  'desafio-vegetais-de-raiz': {
    title: 'Discover Root Vegetables & Tubers',
    category: 'Veggies & Fiber',
    tagline: 'Explore the earthy flavors and phytochemicals of arracacha, beets, yam, carrot, and sweet potato.',
    description: 'A vibrant challenge to transform how you eat roots and tubers. Rich in prebiotic resistant starch, minerals, and beta-carotene, roots deliver steady energy, balanced digestion, and colorful plates.',
    goal: 'Eat at least 4 different varieties of roots or tubers across the week.',
    badgeName: 'Earth Explorer',
    recipes: {
      'rec-raiz-1': {
        name: 'Velvety Arracacha Soup with Ginger & Brazil Nuts',
        description: 'Comforting, silky yellow root soup infused with fresh grated ginger and toasted Brazil nut flakes.',
        ingredients: [
          '400g peeled and diced arracacha (or parsnip)',
          '1 tsp freshly grated ginger',
          '1/2 medium onion, diced',
          '1 tbsp olive oil',
          '500ml homemade vegetable broth or water',
          '3 sliced Brazil nuts for garnish',
          'Fresh chives and salt to taste',
        ],
        instructions: [
          'Sauté onion and ginger in olive oil until gently softened.',
          'Add diced arracacha and hot broth. Simmer for 12 minutes until tender.',
          'Blend until completely smooth and silky.',
          'Adjust salt and serve topped with sliced Brazil nuts and chives.',
        ],
        tips: 'Ginger balances the natural sweetness of arracacha and supports smooth digestion.',
      },
      'rec-raiz-2': {
        name: 'Crispy Rosemary Beet & Sweet Potato Chips',
        description: 'Crunchy oven-baked snack tossed with olive oil, flaky sea salt, and fresh garden rosemary.',
        ingredients: [
          '1 large beet, thinly sliced on a mandoline',
          '1 medium sweet potato, thinly sliced',
          '1 tbsp extra-virgin olive oil',
          '1 tsp chopped fresh rosemary',
          'Flaky sea salt and cracked black pepper to taste',
        ],
        instructions: [
          'Pat the beet and sweet potato slices completely dry with paper towels.',
          'Toss gently in a bowl with olive oil and rosemary.',
          'Arrange in a single layer on a parchment-lined baking sheet.',
          'Bake at 180°C (350°F) for 18–22 minutes until crisp. Finish with flaky salt.',
        ],
        tips: 'Beets are rich in natural nitric oxide, supporting circulation and muscle oxygenation.',
      },
      'rec-raiz-3': {
        name: 'Golden Roasted Yam with Herbs & Garlic Confit',
        description: 'Yam cubes tender inside and crisp outside, scented with thyme and whole unpeeled roasted garlic.',
        ingredients: [
          '500g peeled yam, cut into medium cubes',
          '4 whole garlic cloves, unpeeled',
          '1 sprig thyme and 1 sprig fresh oregano',
          '1 tbsp olive oil',
          'Sea salt and ground turmeric to taste',
        ],
        instructions: [
          'Parboil the yam cubes in salted boiling water for 6 minutes, then drain well.',
          'Transfer to a baking pan with garlic cloves, herbs, turmeric, and olive oil.',
          'Roast at 200°C (400°F) for 20 minutes, tossing halfway until golden.',
        ],
        tips: 'Yam is a powerhouse tuber known for supporting immunity and hormonal balance.',
      },
      'rec-raiz-4': {
        name: 'Warm Roasted Carrot Salad with Orange & Walnuts',
        description: 'Carrots roasted until caramelized, served over arugula with orange zest and toasted walnuts.',
        ingredients: [
          '4 medium carrots, halved lengthwise',
          'Juice and zest of 1/2 orange',
          '2 tbsp chopped toasted walnuts',
          '1 cup fresh arugula',
          '1/2 tbsp olive oil and salt to taste',
        ],
        instructions: [
          'Place carrots on a baking sheet and drizzle with olive oil, orange juice, and salt.',
          'Roast at 200°C (400°F) for 20 minutes until tender with golden edges.',
          'Serve over fresh arugula and top with walnuts and orange zest.',
        ],
        tips: 'Oven heat breaks down carrot cell walls, tripling beta-carotene absorption.',
      },
    },
    tips: [
      {
        title: 'Cook & cool for maximum digestion',
        content: 'Cooking roots and chilling them before reheating builds resistant starch that acts as pure prebiotic fiber.',
      },
      {
        title: 'Yam as a magic thickener',
        content: 'Blend 1 cooked yam to make sauces, soups, and creams velvety without gluten or dairy.',
      },
      {
        title: 'Zero-waste cooking',
        content: 'Beet and carrot tops can be sautéed like greens or added to iron-rich green smoothies.',
      },
    ],
    dailyMissions: {
      1: {
        title: 'Arracacha Day',
        description: 'Prepare a dish with arracacha or parsnip (e.g., Velvety Soup).',
        targetRecipeName: 'Velvety Arracacha Soup with Ginger & Brazil Nuts',
      },
      2: {
        title: 'Beet Day',
        description: 'Try roasted beets or crispy oven-baked beet chips.',
        targetRecipeName: 'Crispy Rosemary Beet & Sweet Potato Chips',
      },
      3: {
        title: 'Sweet Potato Day',
        description: 'Include orange or purple sweet potato at lunch as a low-glycemic carb.',
      },
      4: {
        title: 'Power Yam Day',
        description: 'Roast yam with herbs or blend it into a creamy base for lunch.',
        targetRecipeName: 'Golden Roasted Yam with Herbs & Garlic Confit',
      },
      5: {
        title: 'Caramelized Carrot Day',
        description: 'Make roasted carrots with orange and walnuts for dinner.',
        targetRecipeName: 'Warm Roasted Carrot Salad with Orange & Walnuts',
      },
      6: {
        title: 'Two-Root Combo',
        description: 'Make a mash or roast combining two different root veggies on one plate.',
      },
      7: {
        title: 'Tuber Feast',
        description: 'Celebrate 7 days of variety and note your favorite root vegetable.',
      },
    },
  },
  'desafio-mes-das-fibras': {
    title: 'Fiber & Super Legumes Month',
    category: 'Gut Health',
    tagline: '30 days boosting daily fiber with colorful beans, lentils, chickpeas, seeds, and oats.',
    description: 'A complete monthly challenge to restore metabolic and gut health. Learn proper soaking methods to cook legumes without bloating and hit 30g+ of daily fiber effortlessly.',
    goal: 'Hit your daily fiber target on 25 out of 30 days using legumes and whole grains.',
    badgeName: 'Microbiome Guardian',
    recipes: {
      'rec-fibras-1': {
        name: 'Creamy Red Lentil Dal with Coconut Milk',
        description: 'Aromatic Indian-style dish with red lentils that cook in 15 minutes, scented with ginger, cumin, and cilantro.',
        ingredients: [
          '1 cup rinsed red lentils',
          '1/2 cup light coconut milk',
          '1/2 tbsp curry powder or garam masala',
          '1 grated garlic clove and small piece of ginger',
          '1 diced tomato, deseeded',
          'Fresh cilantro leaves and salt to taste',
        ],
        instructions: [
          'Sauté garlic, ginger, and curry in 1 tbsp olive oil until fragrant.',
          'Add tomato, red lentils, and 2 cups water.',
          'Simmer over medium heat for 12 minutes until lentils break down.',
          'Stir in coconut milk, season with salt, and garnish with fresh cilantro.',
        ],
        tips: 'Red lentils are very easy to digest and do not require long soaking.',
      },
      'rec-fibras-2': {
        name: 'Refreshing Black-Eyed Pea Salad with Mango Vinaigrette',
        description: 'Tropical pairing of tender black-eyed peas with diced mango, yellow bell pepper, and red onion.',
        ingredients: [
          '1 1/2 cups cooked, chilled black-eyed peas',
          '1/2 ripe firm mango, diced',
          '1/2 red onion, finely diced',
          '1/2 yellow bell pepper, diced',
          'Juice of 1 lime and 1 tbsp olive oil',
          'Chopped herbs and salt to taste',
        ],
        instructions: [
          'Combine drained, chilled black-eyed peas with mango, onion, and bell pepper.',
          'Whisk lime juice, olive oil, and salt in a small jar.',
          'Pour over the salad, toss well, and chill 10 minutes before serving.',
        ],
        tips: 'Great source of resistant starch, zinc, and magnesium for warm days.',
      },
    },
    tips: [
      {
        title: 'Gas-free soaking secret',
        content: 'Soak beans and chickpeas for 12–24 hours in water with a squeeze of lemon, changing the water 2–3 times before cooking.',
      },
      {
        title: 'Bay leaf & cumin in the pressure cooker',
        content: 'Always cook legumes with bay leaves and a pinch of cumin to help neutralize fermentable oligosaccharides.',
      },
    ],
    dailyMissions: {
      1: {
        title: 'Start of the Fiber Journey',
        description: 'Add 1 tablespoon of chia or flaxseed to your breakfast.',
      },
      7: {
        title: 'Week 1 Complete',
        description: 'Eat legumes on 5 of your first 7 days.',
      },
      15: {
        title: 'Halfway There: Stronger Microbiome',
        description: 'Prepare Creamy Red Lentil Dal for dinner.',
        targetRecipeName: 'Creamy Red Lentil Dal with Coconut Milk',
      },
      21: {
        title: 'Week 3: Peak Variety',
        description: 'Try a legume you have not eaten in over a month.',
      },
      30: {
        title: 'Fiber Master Celebration!',
        description: 'Celebrate 30 days of gut health and claim your gold badge!',
      },
    },
  },
  'desafio-zero-acucar-refinado': {
    title: 'Zero Refined Sugar Week',
    category: 'Detox & Glycemia',
    tagline: '7 days resetting sugar cravings and rediscovering the sweetness of fruit, cinnamon, and 100% cacao.',
    description: 'Focused on stabilizing insulin levels and restoring your taste buds. Skip white sugar, syrups, and sodas using functional desserts made with ripe fruit and spices.',
    goal: '7 consecutive days without any refined sugar or artificial sweeteners.',
    badgeName: 'Natural Sweetness',
    recipes: {
      'rec-doce-1': {
        name: 'Velvety 100% Cacao & Avocado Mousse with Cinnamon',
        description: 'Creamy dessert packed with healthy fats that satisfies sweet cravings with zero grams of refined sugar.',
        ingredients: [
          '1 small ripe avocado',
          '3 tbsp 100% cacao powder',
          '2 pitted dates soaked in warm water (or 1 very ripe banana)',
          '1/2 tsp ground cinnamon',
          '1 tiny pinch of sea salt to elevate the chocolate',
        ],
        instructions: [
          'Place avocado flesh, cacao, dates, and cinnamon in a food processor or blender.',
          'Blend on high until thick and silky smooth.',
          'Chill for 30 minutes and serve with cacao nibs or fresh strawberries.',
        ],
        tips: 'Magnesium in pure cacao helps ease anxiety and stabilize mood.',
      },
    },
    tips: [
      {
        title: 'Cinnamon as an insulin ally',
        content: 'Ceylon cinnamon helps support insulin sensitivity and smooths post-meal glucose spikes.',
      },
      {
        title: 'Curbing sudden sweet cravings',
        content: 'Drink a glass of warm lemon water or enjoy 2 squares of 85% dark chocolate with a few nuts.',
      },
    ],
    dailyMissions: {
      1: {
        title: 'Ban Sugar from Coffee',
        description: 'Enjoy coffee black or dusted with cinnamon.',
      },
      2: {
        title: 'Fruit Instead of Dessert',
        description: 'Have strawberries, apple with cinnamon, or pineapple with mint after lunch.',
      },
      3: {
        title: 'Magic Cacao Dessert',
        description: 'Make the Cacao & Avocado Mousse.',
        targetRecipeName: 'Velvety 100% Cacao & Avocado Mousse with Cinnamon',
      },
      4: {
        title: 'Label Reading',
        description: 'Check your pantry for hidden maltodextrin, corn syrup, or sucrose.',
      },
      5: {
        title: 'Nut & Seed Snack',
        description: 'Swap cookies for a mix of nuts and seeds.',
      },
      6: {
        title: 'Reset Taste Buds',
        description: 'Notice how simple fruits now taste naturally much sweeter.',
      },
      7: {
        title: 'Sugar-Free Victory!',
        description: 'Finish the week with steady energy and zero afternoon crashes.',
      },
    },
  },
};

export function localizeCulinaryChallenge(challenge: CulinaryChallenge, isEn: boolean): CulinaryChallenge {
  if (!isEn) return challenge;
  const en = EN_CULINARY_CHALLENGES[challenge.id];
  if (!en) {
    return {
      ...challenge,
      dietarySuitability: challenge.dietarySuitability.map(t => EN_TAG_MAP[t] || t),
      recipes: challenge.recipes.map(r => ({
        ...r,
        dietTags: r.dietTags.map(t => EN_TAG_MAP[t] || t),
        difficulty: (EN_DIFFICULTY_MAP[r.difficulty] || r.difficulty) as any,
      })),
    };
  }

  return {
    ...challenge,
    title: en.title,
    category: en.category,
    tagline: en.tagline,
    description: en.description,
    goal: en.goal,
    badgeName: en.badgeName,
    dietarySuitability: challenge.dietarySuitability.map(t => EN_TAG_MAP[t] || t),
    recipes: challenge.recipes.map(recipe => {
      const enRec = en.recipes[recipe.id];
      return {
        ...recipe,
        name: enRec?.name || recipe.name,
        description: enRec?.description || recipe.description,
        ingredients: enRec?.ingredients || recipe.ingredients,
        instructions: enRec?.instructions || recipe.instructions,
        tips: enRec?.tips || recipe.tips,
        dietTags: recipe.dietTags.map(t => EN_TAG_MAP[t] || t),
        difficulty: (EN_DIFFICULTY_MAP[recipe.difficulty] || recipe.difficulty) as any,
      };
    }),
    tips: challenge.tips.map((tip, idx) => ({
      ...tip,
      title: en.tips[idx]?.title || tip.title,
      content: en.tips[idx]?.content || tip.content,
      category: (EN_TIP_CATEGORY_MAP[tip.category] || tip.category) as any,
    })),
    dailyMissions: challenge.dailyMissions.map(mission => {
      const enMission = en.dailyMissions[mission.day];
      return {
        ...mission,
        title: enMission?.title || mission.title,
        description: enMission?.description || mission.description,
        targetRecipeName: enMission?.targetRecipeName || mission.targetRecipeName,
      };
    }),
  };
}

export function getFilteredCulinaryChallenges(profile: UserProfile | null, isEn: boolean = false): CulinaryChallenge[] {
  const baseList = isEn
    ? DEFAULT_CULINARY_CHALLENGES.map(c => localizeCulinaryChallenge(c, true))
    : DEFAULT_CULINARY_CHALLENGES;

  if (!profile) return baseList;

  const restrictions = profile.restrictions || [];
  const allergies = profile.allergies || [];
  const allUserConstraints = [...restrictions, ...allergies].map(s => s.toLowerCase());

  return baseList.map(challenge => {
    // Adapt recipes based on restrictions
    const adaptedRecipes = challenge.recipes.map(recipe => {
      // If user is vegan, warn or swap if recipe is not vegan
      const isVegan = allUserConstraints.some(c => c.includes('vegan'));
      const isGlutenFree = allUserConstraints.some(c => c.includes('glúten') || c.includes('gluten'));
      const isLactoseFree = allUserConstraints.some(c => c.includes('lactose') || c.includes('leite') || c.includes('dairy') || c.includes('milk'));

      let adaptedTips = recipe.tips;
      if (isVegan && !recipe.dietTags.includes('Vegano') && !recipe.dietTags.includes('Vegan')) {
        adaptedTips += isEn
          ? ' (Vegan Tip: swap eggs for aquafaba or mashed tofu).'
          : ' (Dica Vegana: substitua ovos por aquafaba ou tofu amassado).';
      }
      if (isGlutenFree && !recipe.dietTags.includes('Sem glúten') && !recipe.dietTags.includes('Gluten-free')) {
        adaptedTips += isEn
          ? ' (Gluten-Free Tip: use certified gluten-free oat flour).'
          : ' (Dica Sem Glúten: utilize farinha de aveia certificada sem glúten).';
      }
      if (isLactoseFree && !recipe.dietTags.includes('Sem lactose') && !recipe.dietTags.includes('Lactose-free')) {
        adaptedTips += isEn
          ? ' (Lactose-Free Tip: use almond or coconut plant milk).'
          : ' (Dica Sem Lactose: use bebida vegetal de amêndoas ou coco).';
      }

      return {
        ...recipe,
        tips: adaptedTips
      };
    });

    return {
      ...challenge,
      recipes: adaptedRecipes
    };
  });
}
