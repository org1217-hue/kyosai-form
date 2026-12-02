/* =========================================================
 * 徳島県農協職員労働組合 慶弔共済 請求フォーム 共通ロジック
 * 規程：慶弔共済規程（2026年11月29日制定）
 * 台帳：月別シート（部署名／組合員氏名／コード／共済事由／支店番号／
 *       支店名／口座番号／口座名義／共済金額／備考）形式
 * ========================================================= */
(function (global) {
  'use strict';

  /* ---------- 給付種別（コードは既存台帳「コード」シートに合わせる） ---------- */
  const TYPES = {
    8: { key: 't8', label: '誕生日祝',       amount: 2000,  note: 'ＱＵＯカード', limitMonths: null },
    4: { key: 't4', label: '結婚祝金',       amount: 20000, limitMonths: 6, base: '婚姻届提出日' },
    5: { key: 't5', label: '出生祝金',       amount: 10000, limitMonths: 6, base: '出生日' },
    6: { key: 't6', label: '就学祝金',       amount: 5000,  limitMonths: 6, base: '入学日' },
    7: { key: 't7', label: '新築祝金',       amount: 10000, limitMonths: 6, base: '引渡し日', formLabel: '住宅取得祝金' },
    3: { key: 't3', label: '傷病見舞金',     amount: 5000,  limitMonths: 3, base: '復職日（休業終了日）', formLabel: '入院見舞金' },
    1: { key: 't1', label: '死亡共済金',     amount: 10000, limitMonths: 6, base: '死亡日' },
    2: { key: 't2', label: '住宅災害見舞金', amount: 10000, limitMonths: 3, base: '災害発生日' },
  };
  const TYPE_ORDER = [8, 4, 5, 6, 7, 3, 1, 2]; // 請求書の並び順

  /* ---------- 振込先支店（既存台帳「コード」シート） ---------- */
  const BRANCHES = [
    [101, '本店'], [104, '板野'], [106, '藍住'], [107, '北島'], [109, '阿波'], [113, '上板'],
    [120, '名西'], [121, '神山'], [130, '鳴門'], [131, 'うずしお'], [140, '桑野'], [141, '阿南'],
    [142, '上中'], [143, '福井'], [144, '相生'], [150, '海陽'], [151, '美波'], [160, 'あわ市'],
    [161, '市場'], [170, '麻植東部'], [171, '麻植西部'], [180, '脇町'], [181, '美馬'],
    [190, '三加茂'], [191, '池田'],
  ];

  /* ---------- 部署名の候補（過去の台帳から。自由入力も可） ---------- */
  const DEPARTMENTS = [
    '本店', '本店（上板）', '本店購買部', '本店共済部', '本店販売部', '企画管理部付',
    '板野支店', '藍住支店', '北島支店', '阿波支店', '市場支店', '鳴門支店', 'うずしお支店',
    '桑野支店', '阿南支店', '上中支店', '福井支店', '相生支店', '海陽支店', '美波支店',
    '麻植東部支店', '麻植西部支店', '脇町支店', '美馬支店', '三加茂支店', '池田支店',
    'アグリあなん', 'アグリあなんお米屋さん', 'アグリあなん営農経済センター',
    '阿南北部営農経済センター', '海陽営農経済センター', '美波経済センター', '那賀経済センター',
    '板野営農経済センター', '土成営農経済センター', 'あわ市営農経済センター', '吉野川営農経済センター',
    '吉野川予冷センター', '山川経済センター', '北部経済センター', '板東経済センター', '大毛経済センター',
    '脇町営農経済センター', 'みよし営農経済センター', 'JASS-PORTみよし',
    '木沢事業所', '牟岐事業所', '海川加工場', '平谷給油所', '牟岐給油所', '阿南農機SC', '海部農機ＳＣ',
  ];

  /* ---------- 小さなユーティリティ ---------- */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const yen = (n) => Number(n || 0).toLocaleString('ja-JP') + '円';

  function parseDate(s) {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function ymd(d) {
    if (!d) return '';
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function jpDate(s) {
    const d = parseDate(s);
    return d ? d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日' : '';
  }
  function addMonths(d, n) {
    const r = new Date(d.getFullYear(), d.getMonth() + n, d.getDate());
    if (r.getDate() !== d.getDate()) r.setDate(0); // 月末調整
    return r;
  }
  function daysInclusive(a, b) {
    const d1 = parseDate(a), d2 = parseDate(b);
    if (!d1 || !d2) return null;
    return Math.round((d2 - d1) / 86400000) + 1;
  }
  function ageOn(birth, on) {
    const b = parseDate(birth); if (!b) return '';
    const t = on || new Date();
    let a = t.getFullYear() - b.getFullYear();
    if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate())) a--;
    return a;
  }
  // 受付日（日本時間の日付）
  function receivedDay(r) {
    if (r.receivedDate) return r.receivedDate;
    return r.submittedAt ? ymd(new Date(r.submittedAt)) : '';
  }
  // Excel用：日付をUTC基準で渡す（時差で前日にずれるのを防ぐ）
  function xlDate(s) {
    const d = parseDate(s);
    return d ? new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())) : null;
  }
  function toHalf(s) {
    return String(s || '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/[^\d]/g, '');
  }
  function branchName(code) { const b = BRANCHES.find((x) => String(x[0]) === String(code)); return b ? b[1] : ''; }

  /* =========================================================
   * フォームのHTML
   * ========================================================= */
  function dateInput(name, label, opt) {
    opt = opt || {};
    return '<label class="f"><span>' + label + (opt.req ? ' <em>必須</em>' : '') + '</span>' +
      '<input type="date" name="' + name + '"' + (opt.req ? ' data-req="1"' : '') + '></label>';
  }
  function textInput(name, label, opt) {
    opt = opt || {};
    return '<label class="f' + (opt.wide ? ' wide' : '') + '"><span>' + label + (opt.req ? ' <em>必須</em>' : '') + '</span>' +
      '<input type="' + (opt.type || 'text') + '" name="' + name + '"' +
      (opt.req ? ' data-req="1"' : '') + (opt.ph ? ' placeholder="' + esc(opt.ph) + '"' : '') +
      (opt.list ? ' list="' + opt.list + '"' : '') + (opt.mode ? ' inputmode="' + opt.mode + '"' : '') +
      (opt.auto ? ' autocomplete="' + opt.auto + '"' : '') + '></label>';
  }
  function radios(name, label, items, opt) {
    opt = opt || {};
    return '<div class="f wide"><span>' + label + (opt.req ? ' <em>必須</em>' : '') + '</span><div class="chips"' + (opt.req ? ' data-req-radio="' + name + '"' : '') + '>' +
      items.map((it) => '<label class="chip"><input type="radio" name="' + name + '" value="' + esc(it) + '"><b>' + esc(it) + '</b></label>').join('') +
      '</div></div>';
  }

  function formHTML(opts) {
    opts = opts || {};
    const branchOpts = '<option value="">選択してください</option>' +
      BRANCHES.map((b) => '<option value="' + b[0] + '">' + b[1] + '（' + b[0] + '）</option>').join('');
    const deptList = '<datalist id="dept-list">' + DEPARTMENTS.map((d) => '<option value="' + esc(d) + '">').join('') + '</datalist>';

    const sec = {};
    sec[8] = '<p class="hint">記入は不要です。誕生日にＱＵＯカード（2,000円分）を組合から直接お送りします。<br>誕生月の翌月末までに届かない場合のみ、この請求で「未着」としてご連絡ください。</p>';
    sec[4] = '<div class="grid">' + dateInput('marriageDate', '婚姻届提出日', { req: 1 }) +
      textInput('marriageOffice', '婚姻届出役所名', { req: 1, ph: '例：徳島市役所' }) +
      textInput('spouseName', '配偶者の名前', { req: 1 }) + dateInput('spouseBirth', '配偶者の生年月日') + '</div>' +
      '<p class="hint">法律婚が対象です。給付は1回限り（再婚の場合も同様）。</p>';
    sec[5] = '<div class="grid">' + dateInput('birthDate', '出産年月日', { req: 1 }) +
      '<label class="f"><span>出生した子の人数</span><select name="childCount"><option value="1">1人</option><option value="2">2人（双子）</option><option value="3">3人（三つ子）</option></select></label>' +
      textInput('childName', '子の名前', { req: 1, wide: 1, ph: '双子等の場合は「、」で区切って入力' }) + '</div>' +
      '<p class="hint">組合員の実子が対象です。双子・三つ子等は人数分を給付します。</p>';
    sec[6] = '<div class="grid">' + textInput('schoolChild', '子の名前', { req: 1 }) +
      radios('schoolLiving', '生活区分', ['同居', '別居'], { req: 1 }) + '</div>' +
      '<div class="school-rows">' +
      '<div class="grid">' + textInput('elemName', '小学校名') + dateInput('elemDate', '入学日') + '</div>' +
      '<div class="grid">' + textInput('juniorName', '中学校名') + dateInput('juniorDate', '入学日') + '</div>' +
      '<div class="grid">' + textInput('highName', '高校名') + dateInput('highDate', '入学日') + '</div></div>' +
      '<p class="hint">入学した学校の欄だけ記入してください。組合員と同居する子に限ります（養子・継子を含む）。</p>';
    sec[7] = '<div class="grid">' + dateInput('houseDate', '新築（購入）年月日／引渡し日', { req: 1 }) +
      '<label class="f"><span>取得の種類</span><select name="houseKind"><option value="">選択</option><option>新築</option><option>新規購入</option><option>中古物件購入</option><option>建替え</option></select></label></div>' +
      '<p class="hint">引渡しの日が事由発生日です。増改築は対象外です。</p>';
    sec[3] = '<div class="grid">' + textInput('illness', '病名', { req: 1 }) + textInput('hospital', '病院名', { req: 1 }) +
      textInput('hospitalAddr', '所在地・TEL', { wide: 1 }) +
      dateInput('leaveFrom', '休業期間（自）', { req: 1 }) + dateInput('leaveTo', '休業期間（至）', { req: 1 }) +
      '<div class="f"><span>日数</span><output name="leaveDays" class="calc">―</output></div></div>' +
      '<label class="check"><input type="checkbox" name="offDuty" value="1"> 業務外の疾病・負傷による入院です</label>' +
      '<p class="hint">組合員本人が3日以上入院した場合が対象です。<b>領収書と診療報酬明細書（レセプト）の添付が必要です。</b>同一傷病による複数回請求はできません。</p>';
    sec[1] = '<div class="grid">' + dateInput('deathDate', '死亡年月日', { req: 1 }) + textInput('deceasedName', '死亡した人の名前', { req: 1 }) + '</div>' +
      radios('deathRelation', '組合員との関係', ['組合員本人', '配偶者', '子', '親（実親のみ）'], { req: 1 }) +
      '<p class="hint"><b>死亡診断書の写し、または住民票（続柄記載）の写しの添付が必要です。</b></p>';
    sec[2] = radios('disasterCause', '災害の要因', ['火災', '自然災害', 'その他'], { req: 1 }) +
      '<div class="dmg dmg-fire">' + radios('fireDamage', '被害（火災等）', ['全焼・全壊', '半焼・半壊', '一部焼・一部壊']) + '</div>' +
      '<div class="dmg dmg-nature">' + radios('natureDamage', '被害（水害等）', ['全壊・流失', '半壊', '一部壊', '床上浸水']) + '</div>' +
      '<label class="check"><input type="checkbox" name="familyDeath" value="1"> 同居家族の死亡</label>' +
      '<div class="grid">' + textInput('disasterAddr', '所在地', { req: 1, wide: 1 }) + dateInput('disasterDate', '災害発生年月日', { req: 1 }) + '</div>' +
      '<p class="hint"><b>罹災証明書の写し（消防署・市町村発行）の添付が必要です。</b>賃貸住宅でも居住実態があれば対象です。</p>';

    const typeBlocks = TYPE_ORDER.map((c) => {
      const t = TYPES[c];
      return '<div class="type" data-code="' + c + '">' +
        '<label class="type-head"><input type="checkbox" name="types" value="' + c + '">' +
        '<b>' + (t.formLabel || t.label) + '</b><small>' + (c === 8 ? 'ＱＵＯカード 2,000円分' : yen(t.amount)) + '</small></label>' +
        '<div class="type-body">' + sec[c] + '</div></div>';
    }).join('');

    return '' +
      '<form id="kform" novalidate autocomplete="on">' + deptList +
      '<input type="text" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">' +
      '<section class="card"><h2>基本情報・振込先</h2><div class="grid">' +
      textInput('name', '組合員名', { req: 1, auto: 'name' }) +
      textInput('dept', '部署名', { req: 1, list: 'dept-list', ph: '例：上中支店' }) +
      dateInput('birth', '生年月日', { req: 1 }) +
      '<div class="f"><span>年齢</span><output name="age" class="calc">―</output></div>' +
      textInput('tel', '連絡先電話番号', { type: 'tel', mode: 'tel', auto: 'tel', ph: '確認のご連絡用' }) +
      '</div><h3>共済金振込口座（JA徳島市 等の普通口座）</h3><div class="grid">' +
      '<label class="f"><span>支店名 <em>必須</em></span><select name="branchCode" data-req="1">' + branchOpts + '</select></label>' +
      textInput('account', '口座番号', { req: 1, mode: 'numeric', ph: '数字7桁まで' }) +
      textInput('accountName', '口座名義', { ph: '組合員名と同じなら空欄可' }) +
      '</div></section>' +
      '<section class="card"><h2>申請する共済事由 <em>1つ以上選択</em></h2><div class="types">' + typeBlocks + '</div></section>' +
      '<section class="card attach-card" hidden><h2>添付書類</h2>' +
      '<p class="hint" id="attach-need"></p>' +
      '<input type="file" name="files" multiple accept="image/*,application/pdf">' +
      '<p class="hint">写真（スマホで撮影したもの可）またはPDF。1ファイル4MBまで、合計5ファイルまで。添付できない場合は、原本の写しを組合事務局へ提出してください。</p>' +
      '<ul class="file-list"></ul></section>' +
      (opts.admin ? '<section class="card"><h2>証明欄・事務局記入</h2><div class="grid">' +
        textInput('certContent', '証明内容', { wide: 1 }) + dateInput('certDate', '証明年月日') +
        dateInput('receivedDate', '受付日（紙の請求書の受付日）') + '</div>' +
        '<label class="check"><input type="checkbox" name="docsOnPaper" value="1"> 添付書類は紙で受領済み</label></section>' : '') +
      '<section class="card"><h2>備考</h2><textarea name="memo" rows="3" placeholder="連絡事項があれば記入してください"></textarea></section>' +
      '</form>';
  }

  /* =========================================================
   * フォームの動作（表示切替・自動計算）
   * ========================================================= */
  function bindForm(form) {
    const refresh = () => {
      $$('.type', form).forEach((el) => {
        const on = $('input[name=types]', el).checked;
        el.classList.toggle('on', on);
      });
      const cause = (form.querySelector('input[name=disasterCause]:checked') || {}).value;
      $('.dmg-fire', form).hidden = cause !== '火災';
      $('.dmg-nature', form).hidden = cause !== '自然災害';
      const age = ageOn(form.birth.value);
      form.querySelector('output[name=age]').textContent = age === '' ? '―' : age + '歳';
      const d = daysInclusive(form.leaveFrom.value, form.leaveTo.value);
      form.querySelector('output[name=leaveDays]').textContent = d && d > 0 ? d + '日間' : '―';
      // 添付が必要な事由
      const need = [];
      if (isOn(form, 1)) need.push('死亡共済金：死亡診断書の写し または 住民票（続柄記載）の写し');
      if (isOn(form, 2)) need.push('住宅災害見舞金：罹災証明書の写し');
      if (isOn(form, 3)) need.push('入院見舞金：領収書 および 診療報酬明細書（レセプト）');
      const card = $('.attach-card', form);
      card.hidden = need.length === 0;
      $('#attach-need', form).innerHTML = need.map(esc).join('<br>');
    };
    form.addEventListener('input', refresh);
    form.addEventListener('change', (e) => {
      if (e.target.name === 'files') listFiles(form);
      refresh();
    });
    form.account.addEventListener('blur', () => { form.account.value = toHalf(form.account.value); });
    refresh();
    return refresh;
  }
  function isOn(form, code) {
    const cb = form.querySelector('input[name=types][value="' + code + '"]');
    return !!(cb && cb.checked);
  }
  function listFiles(form) {
    const ul = $('.file-list', form);
    const files = Array.from(form.files.files || []);
    ul.innerHTML = files.map((f) => '<li>' + esc(f.name) + '（' + Math.ceil(f.size / 1024) + 'KB）' +
      (f.size > 4 * 1024 * 1024 ? ' <b class="ng">4MBを超えています</b>' : '') + '</li>').join('');
  }

  /* =========================================================
   * 入力値の取り出し
   * ========================================================= */
  function collect(form) {
    const fd = new FormData(form);
    const r = {};
    for (const [k, v] of fd.entries()) {
      if (k === 'files' || k === 'types' || k === 'website') continue;
      r[k] = typeof v === 'string' ? v.trim() : v;
    }
    r.types = fd.getAll('types').map(Number).sort((a, b) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b));
    r.account = toHalf(r.account);
    r.branchName = branchName(r.branchCode);
    if (!r.accountName) r.accountName = r.name;
    r.offDuty = r.offDuty === '1';
    r.familyDeath = r.familyDeath === '1';
    r.docsOnPaper = r.docsOnPaper === '1';
    r.leaveDays = daysInclusive(r.leaveFrom, r.leaveTo);
    r.honeypot = fd.get('website') || '';
    return r;
  }

  async function readFiles(form) {
    const files = Array.from((form.files && form.files.files) || []).slice(0, 5);
    const out = [];
    for (const f of files) {
      if (f.size > 4 * 1024 * 1024) throw new Error('「' + f.name + '」が4MBを超えています。');
      const data = await new Promise((res, rej) => {
        const fr = new FileReader();
        fr.onload = () => res(String(fr.result).split(',')[1]);
        fr.onerror = rej;
        fr.readAsDataURL(f);
      });
      out.push({ name: f.name, mimeType: f.type || 'application/octet-stream', data });
    }
    return out;
  }

  /* =========================================================
   * 入力チェック（errors：送信不可／warnings：審査で確認）
   * ========================================================= */
  function validate(form, r) {
    const errors = [];
    $$('.invalid', form).forEach((el) => el.classList.remove('invalid'));
    const mark = (name, msg) => {
      const el = form.querySelector('[name="' + name + '"]');
      if (el) (el.closest('.f') || el).classList.add('invalid');
      errors.push(msg);
    };
    // 基本情報
    $$('.card:first-of-type [data-req]', form).forEach((el) => {
      if (el.name === 'accountName') return;
      if (!String(el.value).trim()) mark(el.name, (el.closest('.f').querySelector('span').textContent.replace('必須', '').trim()) + 'を入力してください。');
    });
    if (r.account && r.account.length > 7) mark('account', '口座番号は7桁以内の数字で入力してください。');
    if (!r.types.length) errors.push('申請する共済事由を1つ以上選んでください。');
    // 選択された事由の必須項目
    r.types.forEach((c) => {
      const block = form.querySelector('.type[data-code="' + c + '"]');
      const label = TYPES[c].formLabel || TYPES[c].label;
      $$('[data-req]', block).forEach((el) => {
        if (!String(el.value).trim()) mark(el.name, label + '：' + el.closest('.f').querySelector('span').textContent.replace('必須', '').trim() + 'を入力してください。');
      });
      $$('[data-req-radio]', block).forEach((g) => {
        const n = g.getAttribute('data-req-radio');
        if (n === 'fireDamage' || n === 'natureDamage') return;
        if (!form.querySelector('input[name="' + n + '"]:checked')) mark(n, label + '：' + g.parentNode.querySelector('span').textContent.replace('必須', '').trim() + 'を選んでください。');
      });
    });
    if (r.types.includes(6) && !(r.elemName || r.juniorName || r.highName)) mark('elemName', '就学祝金：入学した学校名を入力してください。');
    if (r.types.includes(6)) {
      [['elemName', 'elemDate', '小学校'], ['juniorName', 'juniorDate', '中学校'], ['highName', 'highDate', '高校']].forEach((x) => {
        if (r[x[0]] && !r[x[1]]) mark(x[1], '就学祝金：' + x[2] + 'の入学日を入力してください。');
      });
    }
    if (r.types.includes(2)) {
      if (r.disasterCause === '火災' && !r.fireDamage && !r.familyDeath) mark('fireDamage', '住宅災害見舞金：被害の区分を選んでください。');
      if (r.disasterCause === '自然災害' && !r.natureDamage && !r.familyDeath) mark('natureDamage', '住宅災害見舞金：被害の区分を選んでください。');
    }
    if (r.types.includes(3) && r.leaveDays !== null && r.leaveDays < 1) mark('leaveTo', '入院見舞金：休業期間の日付を確認してください。');
    return { errors, warnings: checkRules(r) };
  }

  /* 規程に照らした審査用チェック（事務局で確認する事項） */
  function checkRules(r, asOf) {
    const w = [];
    const base = parseDate(asOf || receivedDay(r)) || parseDate(ymd(new Date()));
    const due = (code, dateStr) => {
      const d = parseDate(dateStr); const t = TYPES[code];
      if (!d || !t.limitMonths) return;
      const lim = addMonths(d, t.limitMonths);
      if (base > lim) w.push(t.label + '：請求期限（' + t.base + 'から' + t.limitMonths + 'ヶ月＝' + jpDate(ymd(lim)) + '）を過ぎています。（第15条・第18条）');
      if (d > base) w.push(t.label + '：' + t.base + 'が受付日より後の日付です。');
    };
    (r.types || []).forEach((c) => {
      switch (c) {
        case 4: due(4, r.marriageDate); break;
        case 5: due(5, r.birthDate); break;
        case 6:
          if (r.schoolLiving === '別居') w.push('就学祝金：別居の子は対象外です。（第11条）');
          due(6, r.elemDate); due(6, r.juniorDate); due(6, r.highDate); break;
        case 7:
          due(7, r.houseDate);
          if (r.houseKind === '' || r.houseKind == null) w.push('新築祝金：取得の種類（新築・購入・建替え）が未記入です。');
          break;
        case 3:
          if (r.leaveDays != null && r.leaveDays < 3) w.push('入院見舞金：休業期間が3日未満です（3日以上の入院が対象。第8条）。');
          if (!r.offDuty) w.push('入院見舞金：「業務外」の確認にチェックがありません（業務上は労基法の補償が優先）。');
          due(3, r.leaveTo); break;
        case 1: due(1, r.deathDate); break;
        case 2:
          if (r.disasterCause === 'その他') w.push('住宅災害見舞金：災害の要因が「その他」です。火災・自然災害に当たるか審査が必要です。');
          due(2, r.disasterDate); break;
      }
    });
    const needDocs = [1, 2, 3].filter((c) => (r.types || []).includes(c));
    if (needDocs.length && !(r.attachments && r.attachments.length) && !r.docsOnPaper) {
      w.push('添付書類（' + needDocs.map((c) => TYPES[c].formLabel || TYPES[c].label).join('・') + '）が未添付です。原本の写しの提出を確認してください。（第16条）');
    }
    return w;
  }

  /* =========================================================
   * 台帳行（1給付＝1行）への変換
   * ========================================================= */
  function ledgerRows(r) {
    const rows = [];
    const baseRow = (code, note) => ({
      dept: r.dept, name: r.name, code: code, label: TYPES[code].label,
      branchCode: Number(r.branchCode) || '', branchName: r.branchName || branchName(r.branchCode),
      account: r.account, accountName: r.accountName || r.name,
      amount: TYPES[code].amount, note: note || '',
    });
    (r.types || []).forEach((c) => {
      switch (c) {
        case 8: rows.push(baseRow(8, 'ＱＵＯカード')); break;
        case 4: rows.push(baseRow(4, '')); break;
        case 5: {
          const n = Math.max(1, Number(r.childCount) || 1);
          const names = String(r.childName || '').split(/[、,，\s]+/).filter(Boolean);
          for (let i = 0; i < n; i++) rows.push(baseRow(5, names[i] || (n > 1 ? (i + 1) + '人目' : '')));
          break;
        }
        case 6:
          [['elemName', '小学校'], ['juniorName', '中学校'], ['highName', '高校']].forEach((x) => {
            if (r[x[0]]) rows.push(baseRow(6, (r.schoolChild || '') + ' ' + x[1] + '入学'));
          });
          if (!r.elemName && !r.juniorName && !r.highName) rows.push(baseRow(6, r.schoolChild || ''));
          break;
        case 7: rows.push(baseRow(7, r.houseKind || '')); break;
        case 3: rows.push(baseRow(3, r.illness || '')); break;
        case 1: rows.push(baseRow(1, (r.deathRelation || '') + (r.deceasedName ? ' ' + r.deceasedName : ''))); break;
        case 2: rows.push(baseRow(2, [r.disasterCause, r.fireDamage || r.natureDamage, r.familyDeath ? '同居家族の死亡' : ''].filter(Boolean).join('・'))); break;
      }
    });
    rows.forEach((x) => { x.receiptNo = r.receiptNo || ''; x.receivedAt = receivedDay(r); });
    return rows;
  }
  function totalAmount(r) { return ledgerRows(r).reduce((s, x) => s + x.amount, 0); }

  /* =========================================================
   * 請求書（確認・印刷用）表示 ― 様式「慶弔共済請求書」に準拠
   * ========================================================= */
  function sheetHTML(r) {
    const on = (c) => (r.types || []).includes(c);
    const box = (b) => (b ? '☑' : '☐');
    const v = (x) => '<u>' + (esc(x) || '&emsp;&emsp;') + '</u>';
    const detail = {
      8: '（記入不要）',
      4: '婚姻届提出日：' + v(jpDate(r.marriageDate)) + '　婚姻届出役所名：' + v(r.marriageOffice) +
        '<br>配偶者の名前：' + v(r.spouseName) + '　配偶者の生年月日：' + v(jpDate(r.spouseBirth)),
      5: '出産年月日：' + v(jpDate(r.birthDate)) + '　人数：' + v((r.childCount || 1) + '人') + '<br>子の名前：' + v(r.childName),
      6: '子の名前：' + v(r.schoolChild) + '　生活区分：' + box(r.schoolLiving === '同居') + '同居 ' + box(r.schoolLiving === '別居') + '別居' +
        '<br>小学校名：' + v(r.elemName) + '（入学日：' + v(jpDate(r.elemDate)) + '）' +
        '<br>中学校名：' + v(r.juniorName) + '（入学日：' + v(jpDate(r.juniorDate)) + '）' +
        '<br>高 校 名：' + v(r.highName) + '（入学日：' + v(jpDate(r.highDate)) + '）',
      7: '新築（購入）年月日：' + v(jpDate(r.houseDate)) + (r.houseKind ? '（' + esc(r.houseKind) + '）' : ''),
      3: '病名：' + v(r.illness) + '　病院名：' + v(r.hospital) + '<br>所在地・TEL：' + v(r.hospitalAddr) +
        '<br>休業期間：' + v(jpDate(r.leaveFrom)) + '～' + v(jpDate(r.leaveTo)) + '（' + v(r.leaveDays ? r.leaveDays + '日間' : '') + '）' +
        '　' + box(r.offDuty) + '業務外',
      1: '死亡年月日：' + v(jpDate(r.deathDate)) + '　死亡した人の名前：' + v(r.deceasedName) +
        '<br>組合員との関係：' + ['組合員本人', '配偶者', '子', '親（実親のみ）'].map((x) => box(r.deathRelation === x) + x).join(' '),
      2: '災害の要因：' + ['火災', '自然災害', 'その他'].map((x) => box(r.disasterCause === x) + x).join(' ') +
        '<br>被害（火災等）：' + ['全焼・全壊', '半焼・半壊', '一部焼・一部壊'].map((x) => box(r.fireDamage === x) + x).join(' ') +
        '<br>被害（水害等）：' + ['全壊・流失', '半壊', '一部壊', '床上浸水'].map((x) => box(r.natureDamage === x) + x).join(' ') +
        '<br>同居家族の死亡：' + box(r.familyDeath) + '　所在地：' + v(r.disasterAddr) + '　災害発生年月日：' + v(jpDate(r.disasterDate)),
    };
    const att = (r.attachments || []).map((a) => a.url ? '<a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + esc(a.name) + '</a>' : esc(a.name)).join('、');
    return '<div class="sheet">' +
      '<h1>慶弔共済請求書</h1>' +
      '<p class="to">徳島県農業協同組合職員労働組合　宛</p>' +
      (r.receiptNo ? '<p class="rno">受付番号：' + esc(r.receiptNo) + (r.submittedAt ? '　受付日時：' + esc(new Date(r.submittedAt).toLocaleString('ja-JP')) : '') + '</p>' : '') +
      '<h4>【基本情報・振込先】</h4><table class="st">' +
      '<tr><th>組合員名／部署名</th><td>組合員名：' + v(r.name) + '　部署名：' + v(r.dept) + '</td></tr>' +
      '<tr><th>生年月日・年齢</th><td>' + v(jpDate(r.birth)) + '（' + v(ageOn(r.birth, r.submittedAt ? new Date(r.submittedAt) : undefined)) + '歳）' + (r.tel ? '　連絡先：' + v(r.tel) : '') + '</td></tr>' +
      '<tr><th>共済金振込口座</th><td>支店名：' + v(r.branchName ? r.branchName + '（' + r.branchCode + '）' : '') + '<br>口座番号：' + v(r.account) + '<br>口座名義：' + v(r.accountName) + '</td></tr></table>' +
      '<h4>【申請する共済事由】</h4><table class="st ev">' +
      '<tr><th class="c">申請</th><th>共済事由</th><th>詳細記入欄</th></tr>' +
      TYPE_ORDER.map((c) => '<tr class="' + (on(c) ? 'sel' : 'nosel') + '"><td class="c">' + box(on(c)) + '</td><th>' + esc(TYPES[c].formLabel || TYPES[c].label) + '</th><td>' + (on(c) ? detail[c] : '') + '</td></tr>').join('') +
      '</table>' +
      '<h4>【証明欄】</h4><table class="st"><tr><th>証明内容</th><td>' + v(r.certContent) + '</td></tr><tr><th>証明年月日</th><td>' + v(jpDate(r.certDate)) + '</td></tr></table>' +
      (att ? '<p>添付書類：' + att + '</p>' : '') +
      (r.memo ? '<p>備考：' + esc(r.memo) + '</p>' : '') +
      '<p class="total">請求額合計：' + yen(totalAmount(r)) + (on(8) ? '（うちＱＵＯカード2,000円分）' : '') + '</p>' +
      '<p class="note">【注意事項】申請は共済事由発生後、速やかに提出してください。不明な点は組合事務局までお問い合わせください。</p>' +
      '</div>';
  }

  /* =========================================================
   * Excel出力（ExcelJS）
   *   シート1「YYYY.M」：既存台帳と同じ10列（A〜J）
   *   シート2「請求明細」：請求書の全項目＋審査チェック
   *   シート3「集計」：事由別の件数・金額
   * ========================================================= */
  const DETAIL_COLS = [
    ['receiptNo', '受付番号', 16], ['receivedAt', '受付日', 11], ['source', '入力元', 9], ['status', '状態', 8],
    ['dept', '部署名', 18], ['name', '組合員名', 12], ['birth', '生年月日', 11], ['tel', '連絡先', 14],
    ['branchCode', '支店番号', 7], ['branchName', '支店名', 8], ['account', '口座番号', 10], ['accountName', '口座名義', 12],
    ['typesLabel', '共済事由', 22], ['total', '請求額', 9],
    ['marriageDate', '婚姻届提出日', 11], ['marriageOffice', '婚姻届出役所名', 14], ['spouseName', '配偶者の名前', 12], ['spouseBirth', '配偶者の生年月日', 11],
    ['birthDate', '出産年月日', 11], ['childCount', '出生人数', 6], ['childName', '子の名前（出生）', 14],
    ['schoolChild', '子の名前（就学）', 12], ['schoolLiving', '生活区分', 7],
    ['elemName', '小学校名', 12], ['elemDate', '入学日(小)', 11], ['juniorName', '中学校名', 12], ['juniorDate', '入学日(中)', 11],
    ['highName', '高校名', 12], ['highDate', '入学日(高)', 11],
    ['houseDate', '新築(購入)年月日', 11], ['houseKind', '取得の種類', 10],
    ['illness', '病名', 12], ['hospital', '病院名', 14], ['hospitalAddr', '病院所在地・TEL', 18],
    ['leaveFrom', '休業期間(自)', 11], ['leaveTo', '休業期間(至)', 11], ['leaveDays', '日数', 5], ['offDutyLabel', '業務外', 6],
    ['deathDate', '死亡年月日', 11], ['deceasedName', '死亡した人の名前', 12], ['deathRelation', '組合員との関係', 11],
    ['disasterCause', '災害の要因', 9], ['damage', '被害区分', 12], ['familyDeathLabel', '同居家族の死亡', 8],
    ['disasterAddr', '災害所在地', 18], ['disasterDate', '災害発生年月日', 11],
    ['certContent', '証明内容', 14], ['certDate', '証明年月日', 11],
    ['attachLabel', '添付書類', 24], ['memo', '備考', 20], ['warningsLabel', '審査チェック', 50],
  ];
  const DATE_KEYS = ['receivedAt', 'birth', 'marriageDate', 'spouseBirth', 'birthDate', 'elemDate', 'juniorDate', 'highDate', 'houseDate', 'leaveFrom', 'leaveTo', 'deathDate', 'disasterDate', 'certDate'];

  function detailRow(r) {
    const o = Object.assign({}, r);
    o.receivedAt = receivedDay(r);
    o.source = r.source === 'admin' ? '事務局入力' : 'WEB請求';
    o.status = r.status || '';
    o.typesLabel = (r.types || []).map((c) => TYPES[c].label).join('・');
    o.total = totalAmount(r);
    o.offDutyLabel = (r.types || []).includes(3) ? (r.offDuty ? '○' : '') : '';
    o.familyDeathLabel = r.familyDeath ? '○' : '';
    o.damage = r.fireDamage || r.natureDamage || '';
    o.attachLabel = (r.attachments || []).map((a) => a.url || a.name).join('\n');
    o.warningsLabel = checkRules(r).join('\n');
    return o;
  }

  async function exportExcel(records, opt) {
    if (!global.ExcelJS) throw new Error('Excel出力ライブラリが読み込まれていません。');
    opt = opt || {};
    const wb = new global.ExcelJS.Workbook();
    wb.creator = '徳島県農協職員労働組合';
    wb.created = new Date();
    const font = { name: 'ＭＳ Ｐゴシック', size: 11 };
    const head = { fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEBF7' } }, border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } } };
    const thin = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } };

    // --- シート1：台帳（既存の月別シートと同じ並び） ---
    const sheetName = (opt.sheetName || '台帳').replace(/[\\/?*\[\]:]/g, '.').slice(0, 31);
    const ws = wb.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = [
      { header: '部署名', width: 18 }, { header: '組合員氏名', width: 14 }, { header: 'コード', width: 6 },
      { header: '共済事由', width: 14 }, { header: '支店番号', width: 8 }, { header: '支店名', width: 9 },
      { header: '口座番号', width: 10.5 }, { header: '口座名義', width: 14 }, { header: '共済金額', width: 10 },
      { header: '備　　考', width: 22 }, { header: '', width: 3 }, { header: '受付番号', width: 16 }, { header: '受付日', width: 11 },
    ];
    const rows = [];
    records.forEach((r) => ledgerRows(r).forEach((x) => rows.push(x)));
    rows.forEach((x) => {
      const acc = /^\d+$/.test(x.account || '') ? Number(x.account) : (x.account || '');
      ws.addRow([x.dept, x.name, x.code, x.label, x.branchCode, x.branchName, acc, x.accountName, x.amount, x.note, null, x.receiptNo, xlDate(x.receivedAt)]);
    });
    const last = rows.length + 1;
    const totalRow = ws.addRow(['', '合計', '', '', '', '', '', '', { formula: 'SUM(I2:I' + last + ')' }, rows.length + '件']);
    ws.eachRow((row, i) => {
      row.font = font;
      for (let c = 1; c <= 10; c++) row.getCell(c).border = thin;
      if (i === 1) { row.eachCell((cell, c) => { if (c <= 13 && cell.value) { cell.fill = head.fill; cell.border = thin; cell.font = Object.assign({ bold: true }, font); cell.alignment = { horizontal: 'center' }; } }); return; }
      row.getCell(7).numFmt = '0000000';
      row.getCell(9).numFmt = '#,##0_);[Red](#,##0)';
      row.getCell(13).numFmt = 'yyyy/m/d';
    });
    totalRow.font = Object.assign({ bold: true }, font);
    ws.autoFilter = { from: 'A1', to: 'J1' };
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };

    // --- シート2：集計 ---
    const ss = wb.addWorksheet('集計');
    ss.columns = [{ header: 'コード', width: 7 }, { header: '共済事由', width: 16 }, { header: '件数', width: 8 }, { header: '金額', width: 12 }, { header: '備考', width: 14 }];
    const ref = "'" + sheetName + "'";
    [1, 2, 3, 4, 5, 6, 7, 8].forEach((c, i) => {
      const r = i + 2;
      ss.addRow([c, TYPES[c].label,
        { formula: 'COUNTIF(' + ref + '!$C$2:$C$' + last + ',A' + r + ')' },
        { formula: 'SUMIF(' + ref + '!$C$2:$C$' + last + ',A' + r + ',' + ref + '!$I$2:$I$' + last + ')' },
        c === 8 ? 'ＱＵＯカード' : '']);
    });
    ss.addRow(['', '合計', { formula: 'SUM(C2:C9)' }, { formula: 'SUM(D2:D9)' }]);
    ss.eachRow((row, i) => {
      row.font = i === 1 || i === 10 ? Object.assign({ bold: true }, font) : font;
      for (let c = 1; c <= 5; c++) { row.getCell(c).border = thin; if (i === 1) row.getCell(c).fill = head.fill; }
      row.getCell(4).numFmt = '#,##0';
    });

    // --- シート3：請求明細 ---
    const ds = wb.addWorksheet('請求明細', { views: [{ state: 'frozen', xSplit: 6, ySplit: 1 }] });
    ds.columns = DETAIL_COLS.map((c) => ({ header: c[1], key: c[0], width: c[2] }));
    records.forEach((r) => {
      const o = detailRow(r);
      const vals = {};
      DETAIL_COLS.forEach((c) => {
        let v = o[c[0]];
        if (DATE_KEYS.includes(c[0])) v = xlDate(v) || '';
        if (c[0] === 'branchCode' || c[0] === 'childCount' || c[0] === 'leaveDays') v = v === '' || v == null ? '' : Number(v);
        vals[c[0]] = v == null ? '' : v;
      });
      ds.addRow(vals);
    });
    ds.eachRow((row, i) => {
      row.font = font;
      row.alignment = { vertical: 'top', wrapText: true };
      if (i === 1) { row.eachCell((cell) => { cell.fill = head.fill; cell.border = thin; cell.font = Object.assign({ bold: true }, font); }); return; }
      DETAIL_COLS.forEach((c, j) => {
        const cell = row.getCell(j + 1);
        if (DATE_KEYS.includes(c[0])) cell.numFmt = 'yyyy/m/d';
        if (c[0] === 'total') cell.numFmt = '#,##0';
        if (c[0] === 'account') cell.numFmt = '@';
        if (c[0] === 'warningsLabel' && cell.value) cell.font = Object.assign({ color: { argb: 'FFC00000' } }, font);
      });
    });
    ds.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: DETAIL_COLS.length } };

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const fileName = opt.fileName || ('慶弔共済請求_' + sheetName + '.xlsx');
    if (opt.returnBlob) return blob;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    document.body.appendChild(a); a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(a.href); }, 3000);
    return blob;
  }

  /* =========================================================
   * 受付番号・Apps Script 通信
   * ========================================================= */
  function newReceiptNo(prefix) {
    const d = new Date();
    const p = (n, l) => String(n).padStart(l || 2, '0');
    const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
    return (prefix || 'KC') + '-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + rnd;
  }

  async function gasPost(url, payload) {
    // text/plain で送るとプリフライト（CORS事前確認）が発生しない
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(payload), redirect: 'follow' });
    const text = await res.text();
    let json;
    try { json = JSON.parse(text); } catch (e) { throw new Error('送信先からの応答を読み取れませんでした。Apps Script の公開設定（全員）を確認してください。'); }
    if (!json.ok) throw new Error(json.error || '送信に失敗しました。');
    return json;
  }

  global.Kyosai = {
    TYPES, TYPE_ORDER, BRANCHES, DEPARTMENTS,
    formHTML, bindForm, collect, readFiles, validate, checkRules, ledgerRows, totalAmount,
    sheetHTML, exportExcel, newReceiptNo, gasPost,
    util: { receivedDay, $, $$, esc, yen, parseDate, ymd, jpDate, addMonths, daysInclusive, ageOn, branchName },
  };
})(window);
