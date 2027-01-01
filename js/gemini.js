/* ══════════════════════════════════════════════════════════════
   gemini.js — v1.8.8 사용자 Gemini API 키로 부르는 두 가지
     ① ✨ 행동발달 초안 (글자만 — 익명 누가기록 → 초안)
     ② ✍️ 생활 메모 손글씨 → 텍스트 (버튼을 누를 때만 손글씨 그림 전송)
   · API 키는 이 기기의 localStorage 에만 저장한다 (S.settings·백업·GitHub 0)
   · 기본 모델 gemini-2.5-flash-lite → gemini-flash-lite-latest → gemini-flash-latest 순 폴백,
     모두 실패하면 v1beta/models 목록에서 살아 있는 flash 모델을 찾아 차례로 재시도
   ══════════════════════════════════════════════════════════════ */

const KEY_STORE = 'classDiary.geminiKey.v1';
export function getGeminiKey() {
  try { return String(localStorage.getItem(KEY_STORE) || '').trim(); } catch (e) { return ''; }
}
export function setGeminiKey(v) {
  const k = String(v == null ? '' : v).trim();
  try { if (k) localStorage.setItem(KEY_STORE, k); else localStorage.removeItem(KEY_STORE); } catch (e) { /* 무시 */ }
  return k;
}
export function hasGeminiKey() { return !!getGeminiKey(); }

const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models/';
const LIST_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000&key=';
export const MODEL_CHAIN = ['gemini-2.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-flash-latest'];
const REQUEST_TIMEOUT_MS = 22000;

function modelGone(msg, status) {
  return status === 404 || /not found|no longer available|not supported|is not found/i.test(String(msg || ''));
}
function keyInvalid(msg) { return /API_KEY_INVALID|API key not valid|API key expired|invalid api key/i.test(String(msg || '')); }
function friendly(status, detail) {
  const d = String(detail || '');
  if (status === 429 || /quota|rate.?limit|exceeded/i.test(d)) return 'Gemini 사용 한도를 넘었어요 — 잠시 뒤 다시 해 주세요';
  if (keyInvalid(d)) return 'Gemini API 키가 올바르지 않아요 — 설정 → 기타 설정에서 확인해 주세요';
  if (status === 403) return 'Gemini API 키에 권한이 없어요 — 설정 → 기타 설정에서 확인해 주세요';
  if (status === 0) return '네트워크에 연결하지 못했어요';
  return d || ('Gemini 호출에 실패했어요 (HTTP ' + status + ')');
}

async function fetchWithTimeout(url, init, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => { try { ctrl.abort(); } catch (e) { /* 무시 */ } }, ms);
  try {
    return await fetch(url, Object.assign({}, init, { signal: ctrl.signal }));
  } catch (e) {
    const err = new Error(e && e.name === 'AbortError' ? 'Gemini 응답이 늦어요 — 다시 해 주세요' : '네트워크에 연결하지 못했어요');
    err.status = 0; throw err;
  } finally { clearTimeout(timer); }
}

function collectText(data) {
  const cand = data && data.candidates && data.candidates[0];
  const parts = cand && cand.content && cand.content.parts;
  return parts ? parts.map(p => p.text || '').join('') : '';
}

async function requestModel(model, key, parts, opts) {
  const gen = { temperature: opts.temperature == null ? 0.2 : opts.temperature };
  if (opts.maxOutputTokens) gen.maxOutputTokens = opts.maxOutputTokens;
  if (opts.thinkingBudget != null) gen.thinkingConfig = { thinkingBudget: opts.thinkingBudget };
  const res = await fetchWithTimeout(ENDPOINT + model + ':generateContent?key=' + encodeURIComponent(key), {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ role: 'user', parts }], generationConfig: gen })
  }, opts.timeoutMs || REQUEST_TIMEOUT_MS);
  let data = null;
  try { data = await res.json(); } catch (e) { data = null; }
  if (!res.ok || (data && data.error)) {
    const detail = (data && data.error && data.error.message) || ('HTTP ' + res.status);
    const err = new Error(friendly(res.status, detail));
    err.status = res.status; err.detail = detail; throw err;
  }
  if (data && data.promptFeedback && data.promptFeedback.blockReason) {
    const err = new Error('Gemini가 이 내용을 읽지 않았어요 (' + data.promptFeedback.blockReason + ')');
    err.status = 200; throw err;
  }
  const text = collectText(data);
  if (!String(text).trim()) { const err = new Error('Gemini가 빈 답을 보냈어요'); err.status = 200; throw err; }
  return text;
}

async function tryModel(model, key, parts, opts) {
  try {
    const text = await requestModel(model, key, parts, opts);
    return { text, model };
  } catch (e) {
    /* thinkingConfig 가 400 이면 한 번만 빼고 재시도 (키 오류·죽은 모델은 그대로 실패) */
    if (e && e.status === 400 && opts.thinkingBudget != null && !keyInvalid(e.detail) && !modelGone(e.detail, e.status)) {
      const retry = Object.assign({}, opts, { thinkingBudget: null });
      const text = await requestModel(model, key, parts, retry);
      return { text, model };
    }
    throw e;
  }
}

async function listFlashModels(key) {
  try {
    const res = await fetchWithTimeout(LIST_ENDPOINT + encodeURIComponent(key), { method: 'GET' }, 9000);
    if (!res.ok) return [];
    const data = await res.json();
    const list = (data && data.models) || [];
    return list.map(m => String((m && m.name) || '').replace(/^models\//, '')).filter(id => {
      const n = id.toLowerCase();
      if (!/^gemini/.test(n) || !/flash/.test(n)) return false;
      if (/embed|tts|audio|image|live|veo|imagen|learnlm|robotics|computer-use|thinking/.test(n)) return false;
      return true;
    }).sort((a, b) => {
      const pri = id => (/flash-lite-latest/.test(id) ? 0 : /flash-lite/.test(id) ? 1 : /flash-latest/.test(id) ? 2 : 3);
      return pri(a) - pri(b) || a.localeCompare(b);
    });
  } catch (e) { return []; }
}

/** Gemini 호출 — { text, model } */
export async function callGemini(parts, opts = {}) {
  const key = getGeminiKey();
  if (!key) { const e = new Error('⚙ 설정 → 기타 설정에 Gemini API 키를 넣어 주세요'); e.code = 'NOKEY'; throw e; }
  const tried = [];
  const errs = [];
  const models = MODEL_CHAIN.slice();
  let i = 0;
  let listed = false;
  while (tried.length < 5 && i < models.length) {
    let model = models[i++];
    if (!model || tried.includes(model)) continue;
    tried.push(model);
    try { return await tryModel(model, key, parts, opts); }
    catch (e) {
      errs.push(e);
      if (e && keyInvalid(e.detail)) break;               // 키 오류는 다른 모델도 소용없다
      if (!listed && i >= models.length) {
        listed = true;
        const more = await listFlashModels(key);
        more.forEach(id => { if (!models.includes(id)) models.push(id); });
      }
      if (e && e.status === 429 && errs.length >= 2) break;
    }
  }
  const first = errs[0];
  const err = new Error((first && first.message) || 'Gemini 호출에 실패했어요');
  err.detail = errs.map(e => (e && e.message) || '').join(' / ');
  throw err;
}

function cleanReply(text) {
  let t = String(text || '').trim();
  t = t.replace(/^```[a-zA-Z]*\s*/,'').replace(/```\s*$/,'').trim();
  return t.replace(/\n{3,}/g, '\n\n');
}

/* ───────── ② 생활 메모 손글씨 → 텍스트 ───────── */
function canvasImage(canvas) {
  const w0 = canvas && canvas.width, h0 = canvas && canvas.height;
  if (!w0 || !h0) return null;
  const scale = Math.min(1, 1024 / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale)), h = Math.max(1, Math.round(h0 * scale));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(canvas, 0, 0, w, h);
  const url = c.toDataURL('image/jpeg', 0.9);
  return { mime_type: 'image/jpeg', data: url.split(',')[1] || '' };
}

export async function recognizeHandwriting(canvas) {
  const img = canvasImage(canvas);
  if (!img || !img.data) throw new Error('손글씨 판이 비어 있어요');
  const prompt = '이 손글씨 메모 이미지를 정확히 그대로 한국어 텍스트로 옮겨 적어 줘. 글씨만, 설명·제목·따옴표·코드블록 없이. 줄이 바뀌면 줄바꿈으로 유지해. 읽을 수 없는 부분은 빼고 확실한 글자만.';
  const r = await callGemini([{ text: prompt }, { inlineData: img }], { temperature: 0, thinkingBudget: 0, maxOutputTokens: 1024 });
  return { text: cleanReply(r.text), model: r.model };
}

/* ───────── ① ✨ 행동발달 초안 ───────── */
export const BEHAVIOR_SYSTEM_PROMPT = [
  '너는 초등학교 담임교사다. 아래 “출석번호 N번 학생”의 누가기록만 근거로 행동발달기록(종합의견) 초안을 한 문단으로 써라.',
  '규칙:',
  '1. 요즘 초등학교 행동발달 및 종합의견 작성 스타일로, 따뜻하고 긍정적인 나이스체(~함. / ~임.)로 쓴다.',
  '2. 기록에 부정적이거나 아쉬운 행동이 있어도 단점을 그대로 쓰지 말고, 개선하고 있으니 더 나아질 것이라는 희망적이고 긍정적인 표현으로 순화한다. 최대한 긍정적으로 쓴다.',
  '3. 출석번호(예: 4번 학생), 실명, 특정 학생 이름은 절대 쓰지 않는다. 친구는 “친구”, “친구들”, “급우”로만 표현한다.',
  '4. 기록에 없는 내용은 지어내지 않는다.',
  '5. 설명·제목·인사말 없이 초안 본문만 500~800자로 답한다.'
].join('\n');

export async function askBehaviorDraft(anonymizedPayload) {
  const parts = [{ text: BEHAVIOR_SYSTEM_PROMPT + '\n\n' + String(anonymizedPayload || '') }];
  const r = await callGemini(parts, { temperature: 0.6, maxOutputTokens: 2048 });
  return { text: cleanReply(r.text), model: r.model };
}
