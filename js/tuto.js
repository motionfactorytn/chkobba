/* HOW TO PLAY: an interactive lesson for every game. A small table with prepared cards; every step says one thing and
   asks the player to do it (tap the cards), then shows what happens. No engine, no coins, no network.

   A step: { t: [ar, en],            what the coach says
             set: { ... },           changes of the table before the step
             seq: [ ... ],           what to tap, in this order; without it: a "next" button
             bad: [ar, en],          said after a wrong tap (the right place then glows)
             then: { ... },          changes of the table when it is done
             ok: [ar, en] }          said when it is done
   One entry of seq: 'h7' (this card or place) · ['a', 'b'] (one of them) · { all: [...] } (all of them, in any order).
   The table: foes [{ n, back, up }] · center [{ k, cards, stack, label }] · mine { cards, label } · hand [ids] · btns [[id, ar, en, cls]] · tag [ar, en]
   Names that can be tapped: card ids, 'k:<k>' (a whole group), 'f<i>' (the open cards of player i), 'b<i>-<n>' (a face-down card), 'btn:<id>', 'mine'. */
(function () {
  'use strict';

  function L(x) { return !x ? '' : typeof x === 'string' ? x : x[I18n.lang === 'en' ? 1 : 0]; }

  /* ================= the lessons ================= */
  var LESSONS = {
    classic: { img: 'tile-chkobba', name: 'gChkobba', html: 'rulesHtml', face: 'url', steps: [
      { t: ['أهلاً! في <b>الشكبة</b> تأكل أوراق الطاولة بأوراق يدك. أول فريق يصل إلى <b>11</b> أو <b>21</b> نقطة يفوز.', 'Welcome! In <b>Chkobba</b> you take table cards with the cards in your hand. The first team at <b>11</b> or <b>21</b> points wins.'],
        set: { foes: [{ n: 'Sami', back: 3 }], center: [{ k: 't', cards: ['d7', 's2', 'c4', 'h1'], label: ['الطاولة', 'Table'] }], hand: ['h7', 's5', 'c3'], mine: { cards: [], label: ['ما أكلته', 'Your cards'] } } },
      { t: ['ورقة تأكل ورقة <b>بنفس القيمة</b>. اضغط <b>7</b> في يدك، ثم <b>7</b> على الطاولة.', 'A card takes a card of the <b>same value</b>. Tap the <b>7</b> in your hand, then the <b>7</b> on the table.'],
        seq: ['h7', 'd7'], bad: ['ابحث عن السبعتين.', 'Look for the two sevens.'],
        then: { hand: ['s5', 'c3'], center: [{ k: 't', cards: ['s2', 'c4', 'h1'], label: ['الطاولة', 'Table'] }], mine: { cards: ['h7', 'd7'], label: ['ما أكلته', 'Your cards'] } },
        ok: ['ممتاز! وهذه <b>الحيّة</b>: 7 ديناري، تساوي <b>نقطة</b> وحدها.', 'Great! And this is the <b>7 of diamonds</b>: it is worth <b>a point</b> by itself.'] },
      { t: ['يمكنك أيضاً أكل <b>مجموعة</b> مجموعها يساوي ورقتك. اضغط <b>5</b>، ثم الورقتين اللتين مجموعهما <b>5</b>.', 'You can also take <b>several cards</b> that add up to yours. Tap the <b>5</b>, then the two cards that make <b>5</b>.'],
        seq: ['s5', { all: ['c4', 'h1'] }], bad: ['‏4 + 1 = 5. والآس يساوي 1.', '4 + 1 = 5. The ace is worth 1.'],
        then: { hand: ['c3'], center: [{ k: 't', cards: ['s2'], label: ['الطاولة', 'Table'] }], mine: { cards: ['h7', 'd7', 's5', 'c4', 'h1'], label: ['ما أكلته', 'Your cards'] } },
        ok: ['صحيح! 4 + 1 = 5.', 'Right! 4 + 1 = 5.'] },
      { t: ['بقيت ورقة واحدة على الطاولة، وأخذت 2 جديدة. كُلها لتُفرغ الطاولة!', 'One card is left on the table and you have a new 2. Take it and empty the table!'],
        set: { hand: ['c3', 'd2'] }, seq: ['d2', 's2'], bad: ['اضغط 2 في يدك ثم 2 على الطاولة.', 'Tap the 2 in your hand, then the 2 on the table.'],
        then: { hand: ['c3'], center: [{ k: 't', cards: [], label: ['الطاولة', 'Table'] }], mine: { cards: ['h7', 'd7', 's5', 'c4', 'h1', 'd2', 's2'], label: ['ما أكلته', 'Your cards'] } }, win: 1,
        ok: ['<b>شكبة!</b> أفرغت الطاولة: <b>نقطة</b> إضافية.', '<b>Chkobba!</b> You emptied the table: one extra <b>point</b>.'] },
      { t: ['لا شيء تأكله الآن. لرمي ورقة على الطاولة، <b>اضغطها مرتين</b>.', 'Nothing to take now. To put a card on the table, <b>tap it twice</b>.'],
        seq: ['c3', 'c3'], bad: ['اضغط 3 مرتين.', 'Tap the 3 twice.'], then: { hand: [], center: [{ k: 't', cards: ['c3'], label: ['الطاولة', 'Table'] }] }, ok: ['جيد. ينتقل الدور إلى خصمك.', 'Good. Now it is the other player\'s turn.'] },
      { t: ['انتبه: على الطاولة <b>6</b>، وأيضاً <b>4 + 2</b>. معك 6. ماذا تأكل؟', 'Careful: there is a <b>6</b> on the table, and also <b>4 + 2</b>. You have a 6. What do you take?'],
        set: { hand: ['d6'], center: [{ k: 't', cards: ['c4', 'h6', 'd3', 'h2'], label: ['الطاولة', 'Table'] }] }, seq: ['d6', 'h6'], bad: ['إذا وُجدت ورقة بنفس القيمة <b>يجب</b> أن تأكلها هي، لا المجموعة.', 'When a card of the same value is there you <b>must</b> take that one, not the sum.'],
        then: { hand: [], center: [{ k: 't', cards: ['c4', 'd3', 'h2'], label: ['الطاولة', 'Table'] }], mine: { cards: ['h7', 'd7', 's5', 'c4', 'd6', 'h6'], label: ['ما أكلته', 'Your cards'] } }, ok: ['بالضبط. الورقة المماثلة أولاً دائماً.', 'Exactly. The same value always comes first.'] },
      { t: ['نقاط آخر الجولة: <b>الكارطة</b> (أكثر أوراق)، <b>الديناري</b> (أكثر ♦)، <b>الحيّة</b> (7♦)، <b>البرميلة</b> (أكثر سبعات)، وكل <b>شكبة</b>. نقطة لكل واحدة.', 'Points at the end of a round: most <b>cards</b>, most <b>diamonds</b>, the <b>7♦</b>, most <b>sevens</b>, and every <b>chkobba</b>. One point each.'],
        set: { center: [{ k: 'x', cards: ['d7', 'h7', 'd10', 'd4', 's7'] }], hand: [], mine: null, foes: [] } }
    ] },

    m50: { img: 'tile-m50', name: 'm5Name', html: 'm5RulesHtml', face: 'url', steps: [
      { t: ['في <b>شكبة −50</b> كل لاعب وحده، وأوراقك التي أكلتها تبقى <b>مكشوفة</b>: خصومك يستطيعون سرقتها!', 'In <b>Chkobba −50</b> everybody plays alone, and the cards you take stay <b>face up</b>: the others can steal them!'],
        set: { foes: [{ n: 'Mounir', back: 3, up: ['d3'] }], center: [{ k: 'p', cards: ['d2', 's5'], stack: 1, label: ['الكومة الأساسية', 'Table pile'] }], hand: ['h5', 'c3', 's9'], mine: { cards: [], label: ['كفّك المكشوف', 'Your open pile'] } } },
      { t: ['الأكل بـ<b>نفس القيمة</b> فقط، من أعلى الكومة. اضغط <b>5</b> ثم الكومة.', 'You only take the <b>same value</b>, from the top of the pile. Tap the <b>5</b>, then the pile.'],
        seq: ['h5', ['s5', 'k:p']], bad: ['أعلى الكومة 5، ومعك 5.', 'The top of the pile is a 5, and you have a 5.'],
        then: { hand: ['c3', 's9'], center: [{ k: 'p', cards: ['d2'], stack: 1, label: ['الكومة الأساسية', 'Table pile'] }], mine: { cards: ['s5', 'h5'], label: ['كفّك المكشوف', 'Your open pile'] } }, ok: ['الورقتان صارتا أمامك، مكشوفتين.', 'Both cards are now in front of you, face up.'] },
      { t: ['منير كشف <b>3</b>. اسرقها: اضغط <b>3</b> في يدك ثم أوراقه.', 'Mounir shows a <b>3</b>. Steal it: tap your <b>3</b>, then those cards.'],
        seq: ['c3', ['d3', 'f0']], bad: ['اضغط 3 في يدك ثم 3 عند منير.', 'Tap the 3 in your hand, then Mounir\'s 3.'],
        then: { hand: ['s9'], foes: [{ n: 'Mounir', back: 3, up: [] }], mine: { cards: ['s5', 'h5', 'd3', 'c3'], label: ['كفّك المكشوف', 'Your open pile'] } }, ok: ['هكذا! وهو يستطيع أن يفعل نفس الشيء معك.', 'Yes! And the others can do the same to you.'] },
      { t: ['لا تملك ما تأكل به الآن. اضغط ورقتك <b>مرتين</b> لترميها فوق الكومة.', 'You cannot take anything now. Tap your card <b>twice</b> to throw it on the pile.'],
        seq: ['s9', 's9'], bad: ['اضغط ورقتك مرتين.', 'Tap your card twice.'], then: { hand: [], center: [{ k: 'p', cards: ['d2', 's9'], stack: 1, label: ['الكومة الأساسية', 'Table pile'] }] }, ok: ['أحسنت.', 'Well done.'] },
      { t: ['عندك <b>زوج</b> من 2 في يدك؟ يمكنك إنزاله مباشرة. اضغط الزر.', 'A <b>pair</b> of 2s in your hand? You may lay it down at once. Press the button.'],
        set: { hand: ['h2', 'c2', 'd10'], btns: [['pair', 'أنزل زوج 2', 'Lay the pair of 2', 'gold']] }, seq: ['btn:pair'], bad: ['اضغط الزر الذهبي.', 'Press the gold button.'],
        then: { hand: ['d10'], btns: [], mine: { cards: ['s5', 'h5', 'd3', 'c3', 'h2', 'c2'], label: ['كفّك المكشوف', 'Your open pile'] } }, ok: ['الزوج صار من نقاطك، بدل لعب ورقة.', 'The pair now counts for you, instead of playing a card.'] },
      { t: ['<b>ثلاث أوراق متشابهة</b> = قدرة خاصة: تأخذ كل أوراق خصم أو كل الطاولة. اضغط الزر، ثم أوراق منير.', '<b>Three alike</b> = special power: take everything from one player, or the whole table. Press the button, then Mounir\'s cards.'],
        set: { hand: ['h6', 'c6', 's6'], foes: [{ n: 'Mounir', back: 3, up: ['c1', 'h1', 'd4', 's4'] }], btns: [['tri', '⚡ القدرة الخاصة (6×3)', '⚡ Special ability (6×3)', 'gold']] },
        seq: ['btn:tri', ['c1', 'h1', 'd4', 's4', 'f0']], bad: ['الزر أولاً، ثم أوراق منير.', 'The button first, then Mounir\'s cards.'],
        then: { hand: [], btns: [], foes: [{ n: 'Mounir', back: 3, up: [] }], mine: { cards: ['s5', 'h5', 'd3', 'c3', 'h2', 'c2', 'h6', 'c6', 's6', 'c1', 'h1', 'd4', 's4'], label: ['كفّك المكشوف', 'Your open pile'] } }, win: 1, ok: ['ضربة قوية! كل أوراقه عندك.', 'What a move! All those cards are yours.'] },
      { t: ['الحساب: من 1 إلى 7 = <b>5</b> نقاط، و8 و9 و10 = <b>10</b>. ومن ينهي الجولة <b>بلا ورقة مكشوفة</b>: <b dir="ltr">−50</b>! الهدف 200 أو 500.', 'Points: 1 to 7 = <b>5</b>, and 8, 9, 10 = <b>10</b>. Finish a round <b>with no open card</b>: <b>−50</b>! Play to 200 or 500.'], set: { btns: [] } }
    ] },

    cheat: { img: 'tile-cheat', name: 'cxName', html: 'cxRulesHtml', face: 'url', steps: [
      { t: ['في <b>تكذب</b> يفوز من يتخلّص من أوراقه أولاً. اللعبة تعلن فئة، والآن هي <b>7</b>.', 'In <b>Cheat</b> you win by getting rid of your cards. The game announces a rank: now it is <b>7</b>.'],
        set: { tag: ['الإعلان: <b>7</b>', 'Declared: <b>7</b>'], foes: [{ n: 'Sami', back: 5 }, { n: 'Leila', back: 5 }, { n: 'Fethi', back: 5 }], center: [{ k: 'p', cards: [], stack: 1, label: ['الأوراق المرمية', 'Thrown cards'] }], hand: ['h7', 'c7', 's4', 'd9'] } },
      { t: ['معك سبعتان: العبهما <b>بصدق</b>. اختر الورقتين ثم اضغط «العب».', 'You hold two sevens: play them <b>honestly</b>. Choose both, then press "Play".'],
        set: { btns: [['play', 'العب', 'Play', 'green']] }, seq: [{ all: ['h7', 'c7'] }, 'btn:play'], bad: ['اختر السبعتين، ثم «العب».', 'Choose both sevens, then "Play".'],
        then: { hand: ['s4', 'd9'], center: [{ k: 'p', cards: ['#h7', '#c7'], stack: 1, label: ['الأوراق المرمية', 'Thrown cards'] }] }, ok: ['الأوراق تنزل <b>مقلوبة</b>: الخصوم يرون العدد فقط.', 'The cards go <b>face down</b>: the others only see how many.'] },
      { t: ['عاد دورك والإعلان ما زال <b>7</b>، لكنك لا تملك سبعة. <b>اكذب!</b> اختر أي ورقة والعبها.', 'Your turn again, still <b>7</b>, but you have none. <b>Lie!</b> Choose any card and play it.'],
        seq: [['s4', 'd9'], 'btn:play'], bad: ['اختر ورقة واحدة ثم «العب».', 'Choose one card, then "Play".'],
        then: { hand: ['d9'], center: [{ k: 'p', cards: ['#h7', '#c7', '#s4'], stack: 1, label: ['الأوراق المرمية', 'Thrown cards'] }], btns: [] }, ok: ['لم يكذّبك أحد! لو كذّبوك لأخذت كل الأوراق المرمية.', 'Nobody called you! If they had, you would have picked up all the thrown cards.'] },
      { t: ['سامي رمى <b>3 أوراق</b> ويقول إنها 7، لكن سبعتين منها كانتا عندك! اضغط <b>كذّاب!</b>', 'Sami throws <b>3 cards</b> and says they are 7s, but two sevens were yours! Press <b>LIAR!</b>'],
        set: { foes: [{ n: 'Sami', back: 2 }, { n: 'Leila', back: 5 }, { n: 'Fethi', back: 5 }], center: [{ k: 'p', cards: ['#h7', '#c7', '#s4', '#d2', '#s5', '#c9'], stack: 1, label: ['الأوراق المرمية', 'Thrown cards'] }], btns: [['liar', 'كذّاب!', 'LIAR!', 'red']] },
        seq: ['btn:liar'], bad: ['اضغط الزر الأحمر قبل أن يمرّ الوقت.', 'Press the red button before the time is over.'],
        then: { center: [{ k: 'r', cards: ['d2', 's5', 'c9'], label: ['ليست سبعات!', 'Not sevens!'] }], btns: [] }, win: 1, ok: ['كشفته! يجمع كل الأوراق، يظهر إعلان جديد، وأنت تبدأ. لكن لو كان صادقاً لجمعتها أنت.', 'Caught! That player picks everything up, a new rank is announced and you start. Had it been true, the cards would be yours.'] },
      { t: ['إذا اجتمعت عندك <b>4 أوراق من نفس الفئة</b> تخرج من اللعبة وحدها.', '<b>Four cards of the same rank</b> in your hand leave the game by themselves.'], set: { center: [{ k: 'r', cards: [] }], tag: null, foes: [], hand: ['h8', 'd8', 'c8', 's8'] } },
      { t: ['الألقاب: 🥇 <b>الكذاب الكبير</b> +10 🪙 · 🥈 <b>البلعوط</b> +5 · 🥉 <b>فسية</b> +1 · الأخير <b>الخلوق</b>.', 'Ranks: 🥇 +10 🪙 · 🥈 +5 · 🥉 +1 · the last one gets nothing.'], set: { hand: [] } }
    ] },

    behim: { img: 'tile-behim', name: 'bhName', html: 'bhRulesHtml', face: 'url', steps: [
      { t: ['في <b>بهيم</b> نُخرج الأوراق أزواجاً. لكن <b>الري ♥</b> لا زوج له: من يبقى معه هو <b>البهيم</b> 🫏', 'In <b>Behim</b> cards leave in pairs. But the <b>king ♥</b> has no pair: whoever keeps it is the <b>Behim</b> 🫏'],
        set: { foes: [{ n: 'Leila', back: 4 }], center: [{ k: 'p', cards: [], stack: 1, label: ['الأزواج الخارجة', 'Pairs out'] }], hand: ['h3', 's6', 'c3', 'd1', 'h10'] } },
      { t: ['عندك <b>زوج</b>. اضغط ورقتيه (في اللعبة يخرج وحده).', 'You have a <b>pair</b>. Tap its two cards (in the game it leaves by itself).'],
        seq: [{ all: ['h3', 'c3'] }], bad: ['ابحث عن ورقتين بنفس الرقم.', 'Look for two cards with the same number.'],
        then: { hand: ['s6', 'd1', 'h10'], center: [{ k: 'p', cards: ['h3', 'c3'], stack: 1, label: ['الأزواج الخارجة', 'Pairs out'] }] }, ok: ['خرج الزوج إلى الوسط.', 'The pair goes to the middle.'] },
      { t: ['دورك: <b>اسحب ورقة</b> من يد ليلى، دون أن تراها. اختر أي واحدة.', 'Your turn: <b>draw a card</b> from Leila\'s hand without seeing it. Choose any.'],
        seq: [['b0-0', 'b0-1', 'b0-2', 'b0-3']], bad: ['اضغط ورقة مقلوبة عند ليلى.', 'Tap one of Leila\'s face-down cards.'],
        then: { foes: [{ n: 'Leila', back: 3 }], hand: ['s6', 'd6', 'd1', 'h10'] }, ok: ['سحبت <b>6</b>، وعندك 6: زوج جديد!', 'You drew a <b>6</b>, and you have a 6: a new pair!'] },
      { t: ['أخرج زوج الستّات.', 'Put the pair of sixes out.'], seq: [{ all: ['s6', 'd6'] }], bad: ['اضغط الستّتين.', 'Tap the two sixes.'],
        then: { hand: ['d1', 'h10'], center: [{ k: 'p', cards: ['h3', 'c3', 's6', 'd6'], stack: 1, label: ['الأزواج الخارجة', 'Pairs out'] }] }, ok: ['بقيت لك ورقتان فقط.', 'Only two cards left.'] },
      { t: ['الآن ليلى ستسحب منك. يمكنك <b>ترتيب</b> أوراقك لتخدعها. اضغط الورقة التي تتمنى أن تسحبها.', 'Now Leila draws from you. You may <b>reorder</b> your cards to fool the others. Tap the card you hope will be drawn.'],
        seq: ['h10'], bad: ['الري ♥ هو الورقة التي يجب أن تتخلّص منها!', 'The king ♥ is the card to get rid of!'], then: { hand: ['d1'], foes: [{ n: 'Leila', back: 4 }] }, win: 1, ok: ['سحبت الري! صارت هي في خطر.', 'The king is gone! Now Leila is in danger.'] },
      { t: ['من يتخلّص من كل أوراقه ينجو ويأخذ <b>5 🪙</b>. وآخر من يبقى مع الري ♥ هو البهيم. من 3 إلى 5 لاعبين.', 'Whoever gets rid of all cards is safe and gets <b>5 🪙</b>. The last one with the king ♥ is the Behim. 3 to 5 players.'], set: { hand: [], foes: [], center: [{ k: 'x', cards: ['h10'] }] } }
    ] },

    rami: { img: 'tile-rami', name: 'rmName', html: 'rmRulesHtml', face: 'rami', steps: [
      { t: ['في <b>الرامي</b> تنزّل أوراقك في تركيبات وتحاول أن تتخلّص منها كلها. الأقل نقاطاً يفوز.', 'In <b>Rami</b> you lay your cards in combinations and try to get rid of them all. The fewest points win.'],
        set: { foes: [{ n: 'Fethi', back: 7 }], center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['الكومة', 'Pile'] }, { k: 'disc', cards: ['s2a'], stack: 1, label: ['المرمية', 'Thrown'] }], hand: ['h11a', 'h12a', 'c13a', 'd13a', 's13a', 'c4a', 'd4a', 's4a', 'd9a'] } },
      { t: ['كل دور يبدأ بـ<b>السحب</b>. اضغط الكومة.', 'Every turn starts with a <b>draw</b>. Tap the pile.'], seq: [['k:stock', '#x1', '#x2']], bad: ['اضغط الكومة المقلوبة.', 'Tap the face-down pile.'],
        then: { hand: ['h11a', 'h12a', 'h13a', 'c13a', 'd13a', 's13a', 'c4a', 'd4a', 's4a', 'd9a'] }, ok: ['سحبت الري ♥. ممتاز!', 'You drew the king ♥. Excellent!'] },
      { t: ['<b>السلسلة</b>: 3 أوراق متتالية أو أكثر من نفس اللون. اختر سلسلة ♥.', 'A <b>run</b>: 3 or more cards in a row of one suit. Choose the ♥ run.'], seq: [{ all: ['h11a', 'h12a', 'h13a'] }], bad: ['كوال وموجيرة وري، كلها ♥.', 'Jack, queen and king, all ♥.'],
        then: { hand: ['c13a', 'd13a', 's13a', 'c4a', 'd4a', 's4a', 'd9a'], mine: { cards: ['h11a', 'h12a', 'h13a'], label: ['30 نقطة', '30 points'], wide: 1 } }, ok: ['سلسلة صحيحة: 30 نقطة.', 'A correct run: 30 points.'] },
      { t: ['<b>المجموعة</b>: نفس الرقم بألوان مختلفة. اختر الملوك الثلاثة، ثم الأربعات الثلاث.', 'A <b>set</b>: the same number in different suits. Choose the three kings, then the three fours.'], seq: [{ all: ['c13a', 'd13a', 's13a'] }, { all: ['c4a', 'd4a', 's4a'] }], bad: ['الملوك أولاً (3)، ثم الأربعات (3).', 'The 3 kings first, then the 3 fours.'],
        then: { hand: ['d9a'], mine: { cards: ['h11a', 'h12a', 'h13a', 'c13a', 'd13a', 's13a', 'c4a', 'd4a', 's4a'], label: ['30 + 30 + 12 = 72', '30 + 30 + 12 = 72'], wide: 1 }, btns: [['open', 'افتح 72', 'Open 72', 'green']] }, ok: ['المجموع 72 نقطة.', 'Together: 72 points.'] },
      { t: ['أول مرة تنزّل فيها تحتاج <b>71 نقطة</b> على الأقل. معك 72: اضغط <b>افتح</b>.', 'The first time you lay cards you need at least <b>71 points</b>. You have 72: press <b>Open</b>.'], seq: ['btn:open'], bad: ['اضغط الزر الأخضر.', 'Press the green button.'], then: { btns: [] }, win: 1,
        ok: ['فتحت! من يفتح بعدك يحتاج أكثر من 72، إلا إذا أنهى كل أوراقه في نفس الدور.', 'You opened! The next player needs more than 72, unless the whole hand goes down in the same turn.'] },
      { t: ['بعد الفتح يمكنك <b>إضافة</b> ورقة إلى أي تركيبة على الطاولة. اضغط <b>9</b> ثم السلسلة.', 'Once open, you may <b>add</b> cards to any combination on the table. Tap the <b>9</b>, then the run.'],
        set: { center: [{ k: 'm1', cards: ['d6a', 'd7a', 'd8a'], label: ['عند فتحي', 'Fethi\'s'] }], hand: ['d9a', 'c8a', 'h2a'], mine: null }, seq: ['d9a', ['k:m1', 'd6a', 'd7a', 'd8a']], bad: ['‏6 7 8 ثم 9، كلها ♦.', '6 7 8 and then 9, all ♦.'],
        then: { hand: ['c8a', 'h2a'], center: [{ k: 'm1', cards: ['d6a', 'd7a', 'd8a', 'd9a'], label: ['عند فتحي', 'Fethi\'s'] }] }, ok: ['ورقة أقل في يدك.', 'One card less in your hand.'] },
      { t: ['هنا <b>الجوكر</b> يعوّض 8♣، وهي عندك! اضغط 8 ثم التركيبة لتأخذ الجوكر.', 'Here the <b>joker</b> stands for 8♣, and you have it! Tap the 8, then the run, to get the joker.'],
        set: { center: [{ k: 'm1', cards: ['d6a', 'd7a', 'd8a', 'd9a'] }, { k: 'm2', cards: ['c6a', 'c7a', 'J1', 'c9a'] }] }, seq: ['c8a', ['k:m2', 'J1', 'c6a', 'c7a', 'c9a']], bad: ['اضغط 8♣ ثم سلسلة ♣.', 'Tap 8♣, then the ♣ run.'],
        then: { hand: ['J1', 'h2a'], center: [{ k: 'm1', cards: ['d6a', 'd7a', 'd8a', 'd9a'] }, { k: 'm2', cards: ['c6a', 'c7a', 'c8a', 'c9a'] }] }, win: 1, ok: ['الجوكر صار في يدك.', 'The joker is in your hand now.'] },
      { t: ['آخر الدور: <b>ارمِ ورقة</b>. لكن احذر: ورقة تناسب الطاولة ترجع إليك مع <b>+50</b>! أي ورقة ترمي؟', 'End of the turn: <b>throw a card</b>. Careful: a card that fits the table comes back to you with <b>+50</b>! Which one do you throw?'],
        set: { hand: ['d10a', 'h2a'], btns: [['throw', 'ارمِ', 'Throw', 'red']] }, seq: ['h2a', 'btn:throw'], bad: ['‏10♦ تناسب سلسلة ♦ على الطاولة: رميها خطأ (+50). اختر 2 ثم «ارمِ».', '10♦ fits the ♦ run on the table: throwing it is a mistake (+50). Choose the 2, then "Throw".'],
        then: { hand: ['d10a'], btns: [], center: [{ k: 'm1', cards: ['d6a', 'd7a', 'd8a', 'd9a'] }, { k: 'm2', cards: ['c6a', 'c7a', 'c8a', 'c9a'] }, { k: 'disc', cards: ['h2a'], label: ['المرمية', 'Thrown'] }] }, ok: ['صحيح!', 'Right!'] },
      { t: ['من ينهي أوراقه يأخذ <b>0</b> وينتظر، ويواصل الآخرون <b>حتى يبقى لاعب واحد</b>. من لم يفتح يأخذ 100. تنتهي المباراة عند 500.', 'Whoever finishes gets <b>0</b> and waits; the others go on <b>until one player is left</b>. Not opened: 100 points. The match ends at 500.'], set: { hand: [], btns: [] } }
    ] },

    belote: { img: 'tile-belote', name: 'blName', html: 'blRulesHtml', face: 'belote', steps: [
      { t: ['<b>بيلوت</b>: 4 لاعبين في فريقين، وشريكك أمامك. لكل لاعب 8 أوراق. لون واحد يصبح <b>الأتو</b> ويغلب كل الألوان.', '<b>Belote</b>: 4 players, two teams, your partner sits opposite. 8 cards each. One suit becomes <b>trump</b> and beats all the others.'],
        set: { foes: [{ n: 'Leila', back: 4 }, { n: '🤝 Fethi', back: 4 }, { n: 'Sami', back: 4 }], center: [], hand: ['h11', 'h9', 'h1', 'h8', 's1', 's7', 'c1', 'd10'] } },
      { t: ['في الأتو الترتيب يتغيّر: الأقوى هو <b>V</b> (كوال، 20 نقطة) ثم <b>9</b> (14 نقطة) ثم الأس. اضغط أقوى ورقة إذا كان الأتو ♥.', 'In trump the order changes: the strongest is <b>V</b> (jack, 20 points), then the <b>9</b> (14 points), then the ace. Tap your strongest card if ♥ is trump.'],
        seq: ['h11'], bad: ['ليست الأس! ابحث عن حرف V.', 'Not the ace! Look for the letter V.'], ok: ['نعم، الكوال هو سيد الأتو.', 'Yes, the jack is the master of trump.'] },
      { t: ['<b>المزايدة</b>: أعلن كم نقطة سيجمع فريقك وبأي لون. يدك قوية في ♥: اضغط 90 ♥.', '<b>Bidding</b>: say how many points your team will make, and with which suit. You are strong in ♥: press 90 ♥.'],
        set: { btns: [['s', '90 ♠︎', '90 ♠︎', 'white'], ['h', '90 ♥︎', '90 ♥︎', 'white red'], ['pass', 'باس', 'Pass', 'gray']] }, seq: ['btn:h'], bad: ['عندك 4 أوراق ♥ مع V و9: اختر ♥.', 'You have 4 ♥ cards with V and 9: choose ♥.'], then: { btns: [], tag: ['العقد: <b>90 ♥︎</b>', 'Contract: <b>90 ♥︎</b>'] }, ok: ['أعلنت 90. من يريد أن يعلن بعدك يجب أن يقول أكثر.', 'You bid 90. Anybody who bids after you must say more.'] },
      { t: ['سامي لا يصدّقك ويقول <b>كونترا</b>: النقاط ×2! أنت واثق من يدك: ردّ بـ<b>سوركونترا</b>.', 'Sami does not believe you and says <b>Contré</b>: points ×2! You trust your hand: answer <b>Surcontré</b>.'],
        set: { btns: [['sur', 'سوركونترا ×4', 'Surcontré ×4', 'red'], ['pass', 'باس', 'Pass', 'gray']] }, seq: ['btn:sur'], bad: ['«باس» يبقيها ×2. جرّب سوركونترا.', '"Pass" keeps it at ×2. Try surcontré.'], then: { btns: [], tag: ['العقد: <b>90 ♥︎ ×4</b>', 'Contract: <b>90 ♥︎ ×4</b>'] }, ok: ['الجولة الآن ×4. لنلعب!', 'The deal is now worth ×4. Let us play!'] },
      { t: ['ليلى بدأت بـ<b>♠</b>. يجب أن تلعب <b>نفس اللون</b>. اربح اللفة بأقوى ♠ عندك.', 'Leila leads <b>♠</b>. You must <b>follow the suit</b>. Win the trick with your best ♠.'],
        set: { center: [{ k: 't', cards: ['s10', 's8', 's13'], label: ['اللفة', 'Trick'] }] }, seq: ['s1'], bad: ['نفس اللون: ♠. والأس أقوى من 10.', 'Same suit: ♠. The ace beats the ten.'],
        then: { hand: ['h11', 'h9', 'h1', 'h8', 's7', 'c1', 'd10'], center: [{ k: 't', cards: ['s10', 's8', 's13', 's1'], label: ['25 نقطة لفريقك', '25 points for your team'] }] }, ok: ['فريقك أخذ 25 نقطة: 11 + 10 + 4.', 'Your team gets 25 points: 11 + 10 + 4.'] },
      { t: ['الآن الخصم بدأ بـ<b>♦</b> وليس عندك ♦، والخصم هو الغالب: يجب أن <b>تقطع بالأتو</b>.', 'Now the others lead <b>♦</b>, you have none, and they are winning: you must <b>trump</b>.'],
        set: { hand: ['h11', 'h9', 'h1', 'h8', 's7', 'c1'], center: [{ k: 't', cards: ['d1', 'd7', 'd13'], label: ['اللفة', 'Trick'] }] }, seq: [['h8', 'h1', 'h9', 'h11']], bad: ['اختر ورقة ♥ (الأتو).', 'Choose a ♥ card (trump).'],
        then: { hand: ['h11', 'h9', 'h1', 's7', 'c1'], center: [{ k: 't', cards: ['d1', 'd7', 'd13', 'h8'], label: ['أكلتها بالأتو', 'Won with trump'] }] }, win: 1, ok: ['حتى أصغر أتو يغلب أس لون آخر!', 'Even the smallest trump beats the ace of another suit!'] },
      { t: ['<b>إعلانات</b> تُحسب وحدها: 3 متتالية = 20، 4 = 50، 5 = 100، وأربع متشابهة من 100 إلى 200. والري والموجيرة من الأتو (<b>بيلوت</b>) = 20.', '<b>Announcements</b> count by themselves: 3 in a row = 20, 4 = 50, 5 = 100, four alike 100 to 200. King and queen of trump (<b>belote</b>) = 20.'],
        set: { tag: null, foes: [], center: [{ k: 'a', cards: ['c7', 'c8', 'c9'], label: ['تيارس = 20', 'Tierce = 20'] }, { k: 'b', cards: ['h13', 'h12'], label: ['بيلوت = 20', 'Belote = 20'] }], hand: [] } },
      { t: ['إذا جمع فريقك ما أعلنه تأخذ نقاطك + العقد. وإذا <b>طاح</b> يأخذ الخصم كل شيء. أول فريق يصل إلى 501 أو 1001 يفوز. ويوجد أيضاً طور <b>كلاسيكي</b> بورقة مكشوفة.', 'If your team makes its bid, you get your points + the bid. If not, the others get everything. First team at 501 or 1001 wins. There is also a <b>classic</b> way with a turned-up card.'], set: {} }
    ] },

    ouna: { img: 'tile-ouna', name: 'unName', html: 'unRulesHtml', face: 'ouna', steps: [
      { t: ['في <b>أونا</b> تتخلّص من أوراقك قبل الآخرين. ارمِ ورقة من <b>نفس اللون</b> أو <b>نفس الرقم</b>.', 'In <b>Ouna</b> you get rid of your cards before the others. Play a card of the <b>same colour</b> or the <b>same number</b>.'],
        set: { foes: [{ n: 'Sami', back: 5 }, { n: 'Leila', back: 5 }], center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['السحب', 'Draw'] }, { k: 'd', cards: ['p4a'], stack: 1, label: ['الوسط', 'Middle'] }], hand: ['p8a', 't8a', 'tSa', 'oP2a', 'wWa', 'v3a'] } },
      { t: ['في الوسط ورقة <b>وردية</b>. ارمِ ورقتك الوردية.', 'The middle card is <b>pink</b>. Play your pink card.'], seq: ['p8a'], bad: ['نفس اللون: الوردي.', 'Same colour: pink.'],
        then: { hand: ['t8a', 'tSa', 'oP2a', 'wWa', 'v3a'], center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['السحب', 'Draw'] }, { k: 'd', cards: ['p4a', 'p8a'], stack: 1, label: ['الوسط', 'Middle'] }] }, ok: ['أحسنت.', 'Well done.'] },
      { t: ['لم يعد عندك وردي، لكن عندك <b>نفس الرقم</b>. أي ورقة ترمي؟', 'No more pink, but you have the <b>same number</b>. Which card?'], seq: ['t8a'], bad: ['في الوسط 8: ابحث عن 8 أخرى.', 'There is an 8 in the middle: find another 8.'],
        then: { hand: ['tSa', 'oP2a', 'wWa', 'v3a'], center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['السحب', 'Draw'] }, { k: 'd', cards: ['p8a', 't8a'], stack: 1, label: ['الوسط', 'Middle'] }] }, ok: ['صار اللون فيروزياً.', 'Now the colour is turquoise.'] },
      { t: ['<b>المنع ⛔</b> يجعل اللاعب التالي يخسر دوره. ارمِه.', 'The <b>skip ⛔</b> makes the next player lose a turn. Play it.'], seq: ['tSa'], bad: ['الورقة الفيروزية التي عليها علامة المنع.', 'The turquoise card with the skip sign.'],
        then: { hand: ['oP2a', 'wWa', 'v3a'], center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['السحب', 'Draw'] }, { k: 'd', cards: ['t8a', 'tSa'], stack: 1, label: ['الوسط', 'Middle'] }] }, ok: ['سامي خسر دوره!', 'Sami loses a turn!'] },
      { t: ['خصمك رمى <b>+2</b> عليك! ردّ بورقة <b>+2</b> فيسحب التالي <b>4</b>.', 'Somebody plays <b>+2</b> on you! Answer with a <b>+2</b> and the next player draws <b>4</b>.'],
        set: { center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['السحب', 'Draw'] }, { k: 'd', cards: ['tSa', 'tP2a'], stack: 1, label: ['الوسط', 'Middle'] }], tag: ['عليك: <b dir="ltr">+2</b>', 'On you: <b>+2</b>'] }, seq: ['oP2a'], bad: ['فقط +2 تردّ على +2، مهما كان لونها.', 'Only a +2 answers a +2, whatever its colour.'],
        then: { tag: ['على التالي: <b dir="ltr">+4</b>', 'On the next: <b>+4</b>'], foes: [{ n: 'Sami', back: 5 }, { n: 'Leila', back: 9 }], hand: ['wWa', 'v3a'], center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['السحب', 'Draw'] }, { k: 'd', cards: ['tP2a', 'oP2a'], stack: 1, label: ['الوسط', 'Middle'] }] }, win: 1, ok: ['ليلى سحبت 4 أوراق!', 'Leila drew 4 cards!'] },
      { t: ['بقيت ورقتان وستلعب واحدة: قل <b>أونا!</b> أولاً، ثم ارمِ الورقة الملونة.', 'Two cards left and you play one: say <b>Ouna!</b> first, then play the colour card.'],
        set: { tag: null, btns: [['ouna', 'أونا!', 'Ouna!', 'red']] }, seq: ['btn:ouna', 'wWa'], bad: ['الزر أولاً! إذا نسيته تسحب ورقتين.', 'The button first! If you forget it you draw two cards.'],
        then: { hand: ['v3a'], center: [{ k: 'stock', cards: ['#x1', '#x2'], stack: 1, label: ['السحب', 'Draw'] }, { k: 'd', cards: ['oP2a', 'wWa'], stack: 1, label: ['الوسط', 'Middle'] }], btns: [['p', 'وردي', 'Pink', 'cp'], ['o', 'برتقالي', 'Orange', 'co'], ['t', 'فيروزي', 'Turquoise', 'ct'], ['v', 'بنفسجي', 'Purple', 'cv']] }, ok: ['الورقة الملونة تُلعب في أي وقت.', 'The colour card can be played at any time.'] },
      { t: ['الآن اختر اللون. ورقتك الأخيرة <b>بنفسجية</b>…', 'Now choose the colour. Your last card is <b>purple</b>…'], seq: ['btn:v'], bad: ['اختر لون ورقتك الأخيرة: البنفسجي.', 'Choose the colour of your last card: purple.'], then: { btns: [] }, ok: ['ذكي! لا أحد يعرف أنها ورقتك الأخيرة.', 'Clever! You kept the colour you need.'] },
      { t: ['ارمِ ورقتك الأخيرة!', 'Play your last card!'], seq: ['v3a'], then: { hand: [], center: [{ k: 'd', cards: ['wWa', 'v3a'], stack: 1, label: ['الوسط', 'Middle'] }] }, win: 1, ok: ['أنهيت أوراقك: أنت <b>الأول</b> 🥇 (+10 🪙).', 'You finished: you are <b>first</b> 🥇 (+10 🪙).'] },
      { t: ['تذكّر: لا ورقة تصلح؟ <b>اسحب</b> من الكومة. +5 و+4 مثل +2، و🔄 يعكس الاتجاه. من 3 إلى 6 لاعبين.', 'Remember: nothing to play? <b>Draw</b> a card. +5 and +4 work like +2, and 🔄 turns the direction. 3 to 6 players.'], set: { foes: [], center: [{ k: 'x', cards: ['pP5a', 'wP4a', 'oRa'] }] } }
    ] }
  };

  /* ================= the player ================= */
  var root = null, id = '', L0 = null, step = 0, scene = {}, seqAt = 0, picked = {}, done = false, back = null, glowT = 0;

  function src(card) { return card.charAt(0) === '#' ? Cards.back : Cards[L0.face](card); }
  function cardHtml(c, k) { return '<button type="button" class="tt-card" data-k="' + (k || c) + '" data-c="' + c.replace('#', '') + '"><img alt="" src="' + src(c) + '"></button>'; }

  function sceneHtml() {
    var s = scene, h = '';
    h += '<div class="tt-foes">' + (s.foes || []).map(function (f, i) {
      var b = ''; for (var q = 0; q < f.back; q++) b += '<button type="button" class="tt-card tt-back" data-k="b' + i + '-' + q + '"><img alt="" src="' + Cards.back + '"></button>';
      return '<div class="tt-foe"><span class="tt-name">' + f.n + '</span><div class="tt-row">' + b + '</div>' + (f.up ? '<div class="tt-up" data-k="f' + i + '">' + f.up.map(function (c) { return cardHtml(c); }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</div>';
    h += '<div class="tt-mid">' + (s.tag ? '<div class="tt-tag">' + L(s.tag) + '</div>' : '') + '<div class="tt-groups">' + (s.center || []).map(function (g) {
      return '<div class="tt-group' + (g.stack ? ' stack' : '') + '" data-k="k:' + g.k + '"><div class="tt-cards">' + (g.cards.length ? g.cards.map(function (c) { return cardHtml(c); }).join('') : '<span class="tt-empty"></span>') + '</div>' + (g.label ? '<small>' + L(g.label) + '</small>' : '') + '</div>';
    }).join('') + '</div></div>';
    h += '<div class="tt-me">' + (s.mine ? '<div class="tt-mine' + (s.mine.wide ? ' wide' : '') + '" data-k="mine"><div class="tt-cards">' + s.mine.cards.map(function (c) { return cardHtml(c); }).join('') + '</div><small>' + L(s.mine.label) + (s.mine.cards.length && !s.mine.wide ? ' · ' + s.mine.cards.length : '') + '</small></div>' : '') +
      '<div class="tt-hand' + ((s.hand || []).length > 7 ? ' many' : '') + '">' + (s.hand || []).map(function (c) { return cardHtml(c); }).join('') + '</div>' +
      '<div class="tt-btns">' + (s.btns || []).map(function (b) { return '<button type="button" class="tt-btn ' + (b[3] || '') + '" data-k="btn:' + b[0] + '">' + L([b[1], b[2]]) + '</button>'; }).join('') + '</div></div>';
    return h;
  }

  // draw the table again; a card that was somewhere else flies to its new place
  function draw() {
    var box = root.querySelector('.tt-table'), old = {};
    box.querySelectorAll('[data-c]').forEach(function (e) { old[e.dataset.c] = e.getBoundingClientRect(); });
    box.innerHTML = sceneHtml();
    box.querySelectorAll('[data-c]').forEach(function (e, i) {
      var r = e.getBoundingClientRect(), o = old[e.dataset.c];
      if (!e.animate || !r.width) return;
      if (!o) { e.animate([{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 240, delay: Math.min(i, 8) * 25, fill: 'backwards' }); return; }
      if (Math.abs(o.left - r.left) + Math.abs(o.top - r.top) < 3) return;
      e.style.zIndex = 5;
      e.animate([{ transform: 'translate(' + (o.left + o.width / 2 - r.left - r.width / 2) + 'px,' + (o.top + o.height / 2 - r.top - r.height / 2) + 'px) scale(' + (o.width / r.width) + ')' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.22,.8,.25,1)' }).onfinish = function () { e.style.zIndex = ''; };
    });
  }

  function say(html, cls) {
    var b = root.querySelector('.tt-say'); b.className = 'tt-say ' + (cls || ''); b.innerHTML = html;
    if (b.animate) b.animate([{ transform: 'scale(.96)', opacity: .4 }, { transform: 'none', opacity: 1 }], { duration: 200 });
  }
  function apply(ch) { if (ch) Object.keys(ch).forEach(function (k) { scene[k] = ch[k]; }); }

  function begin(n) {
    clearTimeout(glowT);
    step = n; seqAt = 0; picked = {}; done = false;
    var st = L0.steps[n];
    if (st.set) apply(st.set);
    draw(); say(L(st.t));
    root.querySelector('.tt-dots').innerHTML = L0.steps.map(function (x, i) { return '<i class="' + (i < n ? 'was' : i === n ? 'on' : '') + '"></i>'; }).join('');
    if (!st.seq) { done = true; }
    foot();
    if (st.seq) glowT = setTimeout(glow, 6000); // still looking after a while: show where
  }
  function foot() {
    var last = step === L0.steps.length - 1, f = root.querySelector('.tt-foot');
    f.innerHTML = (done ? '<button type="button" class="btn green" data-tt="' + (last ? 'end' : 'next') + '">' + t(last ? 'ttFinish' : 'ttNext') + '</button>' : '<span class="tt-try">👆 ' + t('ttYourTurn') + '</span>') + (step ? '<button type="button" class="tt-prev" data-tt="again">' + t('ttRestart') + '</button>' : '');
  }
  function want() { return L0.steps[step].seq[seqAt]; }
  function targets() { var w = want(); return typeof w === 'string' ? [w] : Array.isArray(w) ? w : w.all.filter(function (k) { return !picked[k]; }); }
  function byKey(k) { return root.querySelector('.tt-table [data-k="' + k + '"]'); }
  function glow() {
    if (!root || done) return;
    root.querySelectorAll('.tt-glow').forEach(function (e) { e.classList.remove('tt-glow'); });
    targets().forEach(function (k) { var e = byKey(k); if (e) e.classList.add('tt-glow'); });
  }
  // the tapped place, or the group it lies in
  function hit(el) {
    var tg = targets();
    for (var e = el; e && e !== root; e = e.parentElement) if (e.dataset && e.dataset.k && tg.indexOf(e.dataset.k) >= 0) return e.dataset.k;
    return '';
  }
  function tapTable(ev) {
    var el = ev.target.closest('[data-k]');
    if (!el || done) return;
    Sfx.unlock();
    var st = L0.steps[step], k = hit(el), w = want();
    if (!k) {
      if (picked[el.dataset.k]) return; // already chosen
      el.classList.remove('tt-shake'); void el.offsetWidth; el.classList.add('tt-shake');
      say(L(st.bad) || L(st.t), 'bad'); Sfx.pop(); glow();
      return;
    }
    Sfx.click();
    var e = byKey(k); if (e) { e.classList.remove('tt-glow'); e.classList.add('tt-sel'); }
    picked[k] = 1;
    if (w.all && targets().length) return;
    seqAt++;
    clearTimeout(glowT);
    if (seqAt < st.seq.length) { picked = {}; glowT = setTimeout(glow, 5000); return; }
    finishStep(st);
  }
  function finishStep(st) {
    done = true;
    var r = root, at = step;
    setTimeout(function () {
      if (root !== r || step !== at) return;
      apply(st.then);
      if (st.win) { Sfx.reward(); r.classList.add('tt-win'); setTimeout(function () { r.classList.remove('tt-win'); }, 900); } else Sfx.play();
      draw(); say('✅ ' + L(st.ok || st.t), 'ok'); foot();
    }, 280);
  }

  function learned() { try { return JSON.parse(localStorage.getItem('chk_tuto') || '{}'); } catch (e) { return {}; } }
  function finish() {
    var m = learned(); m[id] = 1; try { localStorage.setItem('chk_tuto', JSON.stringify(m)); } catch (e) { /* private mode */ }
    Sfx.win();
    say('<b class="tt-big">🎉 ' + t('ttDone') + '</b>' + t('ttDoneSub', { game: t(L0.name) }), 'ok');
    scene = { center: [] }; draw();
    root.querySelector('.tt-dots').innerHTML = L0.steps.map(function () { return '<i class="was"></i>'; }).join('');
    root.querySelector('.tt-foot').innerHTML = '<button type="button" class="btn green" data-tt="play">' + t('ttPlay') + '</button><button type="button" class="btn" data-tt="rules">' + t('ttRules') + '</button><button type="button" class="tt-prev" data-tt="again">' + t('ttRestart') + '</button>';
  }
  function onClick(ev) {
    var b = ev.target.closest('[data-tt]');
    if (!b) { tapTable(ev); return; }
    Sfx.unlock(); Sfx.click();
    var a = b.dataset.tt;
    if (a === 'next') begin(step + 1);
    else if (a === 'again') { scene = {}; begin(0); }
    else if (a === 'end') finish();
    else if (a === 'rules') rules();
    else if (a === 'play') { var g = id; close(true); if (Tuto.onPlay) Tuto.onPlay(g); }
    else if (a === 'close') close();
  }
  function rules() { // the written rules stay one tap away
    Modal.open('<h2>' + t(L0.name) + '</h2><div class="rules">' + t(L0.html) + '</div><div class="sheet-actions"><button class="btn green" data-close>' + t('close') + '</button></div>', { wide: true });
  }
  function close(quiet) {
    if (!root) return;
    clearTimeout(glowT); root.remove(); root = null;
    var b = back; back = null; if (b && !quiet) b();
  }

  var Tuto = {
    LESSONS: LESSONS,
    learned: learned,
    isOpen: function () { return !!root; },
    // onBack: where to go when the lesson is closed before the end
    open: function (game, onBack) {
      if (!LESSONS[game]) return;
      close(true);
      if (Modal.isOpen()) Modal.close();
      id = game; L0 = LESSONS[game]; back = onBack || null; scene = {};
      root = document.createElement('div'); root.className = 'tuto'; root.id = 'tuto'; root.dataset.game = game; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', t(L0.name));
      root.innerHTML = '<div class="tt-top"><button type="button" class="tt-x" id="ttClose" data-tt="close" aria-label="' + t('close') + '">✕</button><b>' + t(L0.name) + '</b><div class="tt-dots"></div><button type="button" class="tt-doc" data-tt="rules">' + t('ttRules') + '</button></div>' +
        '<div class="tt-coach"><img alt="" src="assets/ui/' + L0.img + '.png"><div class="tt-say" aria-live="polite"></div><div class="tt-foot"></div></div><div class="tt-table"></div>';
      root.addEventListener('click', onClick);
      document.body.appendChild(root);
      begin(0);
      if (L0.face === 'belote') Cards.beloteReady().then(function () { if (root && id === 'belote') draw(); });
    },
    close: close
  };
  window.Tuto = Tuto;
})();
