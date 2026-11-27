(() => {
  'use strict';
  const STORAGE_KEY = 'neon-c-quiz:v1';
  const SET_SIZE = 5;
  const SET_COUNT = 8;
  const TOTAL = SET_SIZE * SET_COUNT;
  const COLORS = ['#58f5e6', '#ff4eac', '#c5ff70', '#ffbf69', '#8b8cff'];
  const el = id => document.getElementById(id);
  const ui = {
    setNumber: el('set-number'), setTrack: el('set-track'), answered: el('answered-count'),
    progress: el('progress-fill'), score: el('round-score'), scoreCaption: el('score-caption'),
    scoreLabelEn: el('score-label-en'), scoreLabelJa: el('score-label-ja'), scoreDenominator: el('score-denominator'),
    status: el('panel-status-text'), list: el('question-list'), next: el('next-button'), quiz: el('quiz-panel'), notice: el('notice'),
    error: el('error-box'), complete: el('complete-panel'), celebration: el('celebration')
  };
  let questions = [];
  let quizTitle = '';
  let state = null;
  let noticeTimer = null;

  function parseQuestions(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const titleIndex = lines.findIndex(line => line.trim());
    if (titleIndex < 0) throw new Error('ファイルが空です。');
    const title = lines[titleIndex].trim();
    const parsed = [];
    for (let i = titleIndex + 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const match = line.match(/^(.*?)\s+(正|誤)\s*$/);
      if (!match || !match[1].trim()) throw new Error(`${i + 1}行目を読み取れません。問題文の後ろに「正」または「誤」を指定してください。`);
      parsed.push({ text: match[1].trim().replace(/^[・\s]+/, ''), answer: match[2] });
    }
    if (parsed.length < TOTAL) throw new Error(`問題が${parsed.length}問しかありません。8セット分として${TOTAL}問以上必要です。`);
    return { title, questions: parsed };
  }

  function shuffledIndices() {
    const indices = questions.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    return indices;
  }

  function freshState() {
    state = { version: 1, order: shuffledIndices(), set: 0, answers: {} };
    save();
  }

  function validState(value) {
    if (!value || value.version !== 1 || !Array.isArray(value.order) || value.order.length !== questions.length ||
        new Set(value.order).size !== questions.length || value.order.some(n => !Number.isInteger(n) || n < 0 || n >= questions.length) ||
        !Number.isInteger(value.set) || value.set < 0 || value.set > SET_COUNT || !value.answers || typeof value.answers !== 'object' || Array.isArray(value.answers)) return false;
    const visibleCount = Math.min(value.set * SET_SIZE, TOTAL);
    const visible = new Set(value.order.slice(0, visibleCount));
    for (const [key, answer] of Object.entries(value.answers)) {
      const index = Number(key);
      if (!Number.isInteger(index) || !visible.has(index) || !answer || !['正', '誤'].includes(answer.choice) || typeof answer.correct !== 'boolean' || answer.correct !== (answer.choice === questions[index].answer)) return false;
    }
    if (Object.keys(value.answers).length !== visibleCount && value.set > 0) return false;
    return true;
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    catch (_) { showNotice('進行状況を保存できません。このブラウザではリロード後に再開できない場合があります。'); }
  }

  function restore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) { freshState(); return; }
      const parsed = JSON.parse(raw);
      if (validState(parsed)) state = parsed;
      else { freshState(); showNotice('保存データに問題があったため、新しいランを開始しました。'); }
    } catch (_) {
      freshState();
      showNotice('保存データを読み込めなかったため、新しいランを開始しました。');
    }
  }

  function showNotice(message) {
    ui.notice.textContent = message;
    ui.notice.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { ui.notice.hidden = true; }, 5000);
  }

  function currentIndices() { return state.order.slice(state.set * SET_SIZE, state.set * SET_SIZE + SET_SIZE); }
  function answeredTotal() { return Object.keys(state.answers).length; }
  function roundCorrect(indices = currentIndices()) { return indices.filter(index => state.answers[index]?.correct).length; }

  function render() {
    const finished = state.set === SET_COUNT;
    ui.setNumber.textContent = finished ? '08' : String(state.set + 1).padStart(2, '0');
    ui.setTrack.replaceChildren();
    for (let i = 0; i < SET_COUNT; i++) {
      const segment = document.createElement('span');
      if (i < state.set) segment.classList.add('active');
      if (!finished && i === state.set) segment.classList.add('active');
      ui.setTrack.append(segment);
    }
    const totalAnswered = answeredTotal();
    ui.answered.textContent = String(totalAnswered);
    ui.progress.style.width = `${Math.min(100, totalAnswered / TOTAL * 100)}%`;
    const indices = finished ? [] : currentIndices();
    const completeRound = finished || indices.every(index => state.answers[index]);
    const correct = finished ? roundCorrect(state.order) : roundCorrect(indices);
    ui.scoreLabelEn.textContent = finished ? 'TOTAL SCORE' : 'ROUND SCORE';
    ui.scoreLabelJa.textContent = finished ? '総合正解数' : 'セット正解数';
    ui.scoreDenominator.textContent = finished ? ` / ${TOTAL}` : ' / 5';
    ui.score.textContent = String(correct);
    ui.scoreCaption.textContent = finished ? 'FINAL SCORE' : completeRound ? (correct === SET_SIZE ? '✦ PERFECT ROUND' : 'ROUND COMPLETE') : 'ANSWER ALL QUESTIONS';
    ui.status.textContent = finished ? 'MISSION COMPLETE' : completeRound ? 'ROUND CLEAR' : 'SYSTEM READY';
    ui.list.replaceChildren();
    if (finished) {
      ui.quiz.hidden = true;
      ui.complete.hidden = false;
      renderComplete();
      return;
    }
    ui.quiz.hidden = false;
    ui.complete.hidden = true;
    indices.forEach((index, position) => ui.list.append(makeQuestion(index, position)));
    ui.next.disabled = !completeRound;
    ui.next.innerHTML = state.set === SET_COUNT - 1 ? '結果を見る <span aria-hidden="true">↗</span>' : '新しい問題 <span aria-hidden="true">↗</span>';
  }

  function makeQuestion(index, position) {
    const answer = state.answers[index];
    const row = document.createElement('article');
    row.className = 'question-row';
    const number = document.createElement('div');
    number.className = 'question-number';
    number.textContent = `Q${String(position + 1).padStart(2, '0')}`;
    const copy = document.createElement('div');
    copy.className = 'question-copy';
    copy.textContent = questions[index].text;
    const controls = document.createElement('div');
    controls.className = 'answer-area';
    controls.setAttribute('aria-label', `問題 ${position + 1} の回答`);
    for (const choice of ['正', '誤']) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'answer-button';
      button.dataset.answer = choice;
      button.textContent = choice;
      button.disabled = Boolean(answer);
      if (answer?.choice === choice) button.classList.add('selected', answer.correct ? 'correct-pick' : 'wrong-pick');
      button.setAttribute('aria-label', `${choice}と回答`);
      button.addEventListener('click', () => submitAnswer(index, choice));
      controls.append(button);
    }
    const result = document.createElement('span');
    result.className = `result ${answer ? answer.correct ? 'correct' : 'incorrect' : 'pending'}`;
    result.setAttribute('aria-live', 'polite');
    result.textContent = answer ? answer.correct ? '✓ 正解' : '✕ 不正解' : '未回答';
    controls.append(result);
    row.append(number, copy, controls);
    return row;
  }

  function submitAnswer(index, choice) {
    if (state.answers[index]) return;
    state.answers[index] = { choice, correct: choice === questions[index].answer };
    save();
    const indices = currentIndices();
    const done = indices.every(questionIndex => state.answers[questionIndex]);
    const perfect = done && roundCorrect(indices) === SET_SIZE;
    render();
    if (perfect) celebrate(false);
  }

  function renderComplete() {
    const score = roundCorrect(state.order);
    const perfect = score === TOTAL;
    ui.complete.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = perfect ? 'ALL CLEAR' : 'RUN COMPLETE';
    const details = document.createElement('p');
    details.textContent = perfect ? '全40問正解。見事なクリアです。' : '挑戦完了！';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'restart-button';
    button.textContent = '最初から挑戦';
    button.addEventListener('click', () => { freshState(); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
    ui.complete.append(heading, details, button);
    if (perfect && !state.celebrated) {
      state.celebrated = true;
      save();
      celebrate(true);
    }
  }

  function celebrate(big) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    ui.celebration.replaceChildren();
    ui.celebration.classList.toggle('big', big);
    const count = big ? 110 : 46;
    for (let i = 0; i < count; i++) {
      const spark = document.createElement('i');
      const startX = 8 + Math.random() * 84;
      const startY = big ? 15 + Math.random() * 45 : 35 + Math.random() * 25;
      spark.className = `spark${Math.random() < .36 ? ' confetti' : ''}`;
      spark.style.left = `${startX}%`;
      spark.style.top = `${startY}%`;
      spark.style.setProperty('--spark', COLORS[Math.floor(Math.random() * COLORS.length)]);
      spark.style.setProperty('--dx', `${(Math.random() - .5) * (big ? 360 : 210)}px`);
      spark.style.setProperty('--dy', `${(Math.random() - .55) * (big ? 300 : 180)}px`);
      spark.style.animationDelay = `${Math.random() * .34}s`;
      ui.celebration.append(spark);
    }
    setTimeout(() => { ui.celebration.replaceChildren(); ui.celebration.classList.remove('big'); }, big ? 5000 : 3000);
  }

  ui.next.addEventListener('click', () => {
    const indices = currentIndices();
    if (!indices.every(index => state.answers[index])) return;
    state.set++;
    save();
    render();
    if (state.set === SET_COUNT) window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  async function init() {
    try {
      let data;
      if (window.location.protocol === 'file:') {
        if (!window.QUIZ_DATA || !Array.isArray(window.QUIZ_DATA.questions)) {
          throw new Error('問題データ quiz-data.js を読み込めません。同じフォルダーに置かれているか確認してください。');
        }
        data = window.QUIZ_DATA;
        if (data.questions.length < TOTAL || data.questions.some(question => !question.text || !['正', '誤'].includes(question.answer))) {
          throw new Error('quiz-data.js の問題データが不正です。');
        }
      } else {
        const response = await fetch('./mondai.txt', { cache: 'no-store' });
        if (!response.ok) throw new Error('mondai.txt を取得できませんでした。ファイルが同じフォルダーにあるか確認し、ローカルサーバーを再起動してください。');
        data = parseQuestions(await response.text());
      }
      questions = data.questions;
      quizTitle = data.title;
      restore();
      render();
    } catch (error) {
      ui.quiz.hidden = true;
      ui.error.hidden = false;
      ui.error.textContent = `クイズを開始できません: ${error.message} ページを再読み込みして再試行してください。`;
    }
  }
  init();
})();
