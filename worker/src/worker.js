// ============================================================
// المنصّة الموحّدة — Auth Worker  (النسخة 2: متعدّد المشاريع)
// قاعدة البيانات: D1 (studyzone-db) — مربوطة باسم  DB
// سر الإعداد الأولي: متغيّر سرّي اسمه  SETUP_SECRET
// التغييرات عن النسخة 1:
//   - قراءة project_id لكل مستخدم وإرجاعه في /login و /me مع بيانات المشروع
//   - owner و comms: وصول شامل لكل المشاريع | admin و user: مقيّدون بمشروعهم
//   - مسارات جديدة (Owner فقط): /projects , /projects/add , /projects/update
//   - الإشعار يذكر اسم المشروع
//   - توافق مؤقت: عند وجود مشروع واحد فقط تعمل الواجهة الحالية بلا تعديل
// ============================================================

const ROLES = ["owner", "admin", "comms", "user"];

// حدود محاولات الدخول (جدول login_attempts)
const LOGIN_WINDOW_MIN = 15;   // نافذة الحساب بالدقائق
const LOGIN_MAX_EMAIL  = 5;    // فشل متتالٍ لنفس الإيميل قبل الحجب
const LOGIN_MAX_IP     = 20;   // فشل من نفس الـIP عبر أي حساب (يمنع العدّ على الحسابات)

// Reels Gen — موسيقى ElevenLabs (جدول ai_usage)
const MUSIC_DAILY_MAX  = 20;   // مقطوعات لكل مستخدم خلال 24 ساعة
const MUSIC_MIN_SEC    = 10;
const MUSIC_MAX_SEC    = 90;
const MUSIC_PROMPT_MAX = 500;  // أحرف وصف الموسيقى
// Reels Gen — صياغة السكريبت (Gemini) والتعليق الصوتي (ElevenLabs) لكل من يملك الأداة
const SCRIPT_DAILY_MAX = 60;   // صياغات لكل مستخدم خلال 24 ساعة
const SCRIPT_MAX_CHARS = 4000; // سكريبت المستخدم
const VOICE_DAILY_MAX  = 40;   // تعليقات صوتية لكل مستخدم خلال 24 ساعة
const VOICE_MAX_CHARS  = 1200; // نص التعليق كاملاً (ريل 45 ث ≈ 500–700 حرف)
const VOICE_NAME       = "mazen";            // يُبحث عنه في أصوات الحساب ثم في مكتبة ElevenLabs
const VOICE_NAME_FULL  = "mazen lawand";
const VOICE_MODEL      = "eleven_multilingual_v2";
// Reels Gen — تلخيص الكلام: Gemini يسمع صوت الفيديو ويختار أفكاراً كاملة
const MOMENTS_DAILY_MAX = 30;                 // تحليلات لكل مستخدم خلال 24 ساعة
const MOMENTS_MAX_BYTES = 40 * 1048576;       // صوت Opus ≈ 11 MB للساعة
const MOMENTS_MAX_SEGS  = 3000;
const CRITIQUE_DAILY_MAX = 90;                 // جولات نقد لكل مستخدم خلال 24 ساعة (حتى 3 لكل ريل)
// Text Transcription — تفريغ الصور بـ Gemini (تفريغ الجهاز لا يمرّ من هنا)
const TRANSCRIBE_DAILY_MAX  = 60;               // طلبات لكل مستخدم خلال 24 ساعة (حتى 6 صور لكل طلب)
const MEETING_DAILY_MAX     = 30;               // أجزاء اجتماعات (10 دقائق لكل جزء) لكل مستخدم خلال 24 ساعة
const MAGNIFIC_DAILY_MAX    = 15;               // صور «أسلوب DISC» (Magnific، رصيد مدفوع) لكل مستخدم خلال 24 ساعة
// طلبات الصلاحيات: أدوات بالطلب الواحد، أدوات بالـ 24 ساعة، وأيام قبل إعادة طلب أداة انرفضت
const ACCESS_MAX_PER_REQUEST = 12, ACCESS_DAILY_MAX = 20, ACCESS_RETRY_DAYS = 7;
// Pages that report presence (presence.js): the projects page, the five poster projects and the tools
const PRESENCE_TOOLS = ["home", "hope-center", "study-zone", "children-university", "disc", "leap", "guideline-assistant", "thumbnail-gen",
  "reels-gen", "text-transcription", "meeting-transcription", "booklet-maker", "flipbook", "presentation-maker", "business-card"];
// الأرشيف: كل تصميم يُنزَّل من Poster Maker وThumbnail Gen، مع ملف مشروعه، في قاعدة ARCHIVE المنفصلة
const ARCHIVE_PROJECTS = ["study-zone", "hope-center", "children-university", "leap", "disc", "thumbnail-gen", "business-card"];
const ARCHIVE_CHUNK = 700 * 1024;               // بايت لكل قطعة (base64 ≈ 0.93 MB، تحت حدّ السجل 2 MB)
const ARCHIVE_MAX_FILE = 15 * 1048576, ARCHIVE_MAX_PROJECT = 25 * 1048576;
const ARCHIVE_DB_LIMIT = 500 * 1048576;         // حجم قاعدة D1 بالخطة المجانية
const MAGNIFIC_API = "https://api.magnific.com/v1/ai/text-to-image/nano-banana-pro";
// برومبت «أسلوب DISC» كما كتبه فريق التصميم — ثابت هنا، فلا يصلح المفتاح لتوليد أي شيء آخر
const DISC_STYLE_PROMPT =
"Transform the subject of the reference image into a clean, modern 3D illustration in the style of premium tech-brand 3D icons. Keep the main subject, composition and idea recognizable, but restyle everything into this look:\n\n" +
"STYLE: stylized 3D render, simplified chunky shapes, thick rounded edges with large soft bevels, no sharp corners, minimal details, friendly and playful but professional. Any text, symbols, lines or icons become raised, extruded 3D elements attached to surfaces, like soft plastic pieces, never flat drawings.\n\n" +
"CHARACTERS (if any): turn people or creatures into a cute rounded robot with a capsule-shaped segmented body, a dark screen-face with two glowing white vertical oval eyes, mechanical arms with visible rounded joints, and thin glowing white light strips on the body seams.\n\n" +
"MATERIALS: soft matte plastic and smooth clay-like surfaces, very subtle satin sheen on the edges, no metallic chrome, no glossy reflections.\n\n" +
"STRICT COLOR PALETTE (use only these):\n" +
"- Primary dominant color: deep navy blue #023c54 — for large surfaces, boards, screens, frames, bases and structures.\n" +
"- Secondary color: silver gray #848484 — for character bodies, devices, arms, joints and mechanical parts.\n" +
"- Accent color: warm orange #f99d1c — used very sparingly, only on one or two tiny details (a small button, a light, a marker) when needed.\n" +
"- White only for tiny highlights: eyes, raised text and thin light strips.\n" +
"No other colors.\n\n" +
"LIGHTING: soft diffused studio lighting from top-left, gentle ambient occlusion, soft contact shadows, smooth gradients, no harsh shadows.\n\n" +
"COMPOSITION: isolated object centered, slight three-quarter view, clean silhouette, plain pure white background (or transparent), no environment, no floor texture.\n\n" +
"RENDER: Blender / Cinema 4D, Octane render quality, ultra-clean, high detail, 4K.";
// DISC نموذج 3 («فتح باب التسجيل»): الشخصية الثابتة كما كتبها فريق التصميم، والمستخدم يكتب المشهد فقط
const DISC_T3_CHARACTER =
"Visual Style: High-quality, clean, studio-rendered 3D animation style, similar to Pixar or illumination (not hand-drawn, but rendered CGI).\n" +
"Character Profile: A young male student, approximately 27 years old, with a warm, friendly, and approachable expression. His skin is detailed with subtle, realistic facial hair stubble and faint pores. His most defining features are his very large, distinctive round black-rimmed glasses (like a modern Harry Potter style), large expressive brown eyes, and thick, wavy, dark-brown hair that is stylishly tousled and curly.\n" +
"Lighting & Quality: Soft, professional studio lighting with a clean, light grey gradient background. Ultra-detailed textures, particularly on skin, hair strands, and clothing fabric.\n" +
"The reference image shows this same young man: keep his face, hair and glasses, but ignore its photo style, clothes, pose and drawings.";
const DISC_T3_LAYOUT =
"Generate a scene with light gray background walls (#EBEBEB), softly lit and plain. Wide 4:3 frame. " +
"The character and the scene's props fill the left two-thirds of the frame; the right third is calm, plain light gray, with nothing important in it, because text will cover it. " +
"No text, letters, logos or watermarks anywhere in the image.";
const DISC_SCENE_MAX = 800;                     // حروف وصف المشهد
const TRANSCRIBE_MAX_IMAGES = 6;
const TRANSCRIBE_MAX_BYTES  = 30 * 1048576;
const TRANSCRIBE_INLINE_BYTES = 1536 * 1024;
// نوع «فاتورة» (قسم المحاسبة): خاناته الثابتة — [العنوان بالواجهة، اسمها بردّ Gemini]
const INVOICE_FIELDS = [["تاريخ الفاتورة", "invoice_date"], ["رقم الفاتورة", "invoice_number"], ["تفاصيل الفاتورة (انكليزي)", "details_en"], ["المبلغ الإجمالي", "total"]];   // up to this the images travel inside the request, not uploaded first
// HC-HR — قراءة الهوية الشخصية لإدخالها (/extract/id)، من خادم HC-HR بمفتاح HCHR_API_KEY
const EXTRACT_DAILY_MAX = 300;                  // طلبات خلال 24 ساعة لخادم HC-HR كله
const EXTRACT_MAX_FILES = 4;                    // وجه الهوية وظهرها، وربما صفحة من جواز السفر
const EXTRACT_MAX_BYTES = 20 * 1048576;
const EXTRACT_MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
/* The fields an ID card returns, named as HC-HR's columns so the form fills without a lookup.
   [name, what Gemini is told it is]. Every value is a string, "" when the document has none. */
const EXTRACT_ID_FIELDS = [
  ["national_number", "the national number (الرقم الوطني), digits only"],
  ["first_name_ar", "the holder's first name (الاسم), in Arabic as printed"],
  ["last_name_ar", "the family name (النسبة / الكنية), in Arabic as printed"],
  ["father_name_ar", "the father's name (اسم الأب), in Arabic as printed"],
  ["mother_name_ar", "the mother's name (اسم الأم) as printed, first and family name together"],
  ["first_name_en", "first_name_ar written in Latin letters the way Syrian names usually are (e.g. محمد → Mohammad)"],
  ["last_name_en", "last_name_ar in Latin letters, the same way"],
  ["father_name_en", "father_name_ar in Latin letters, the same way"],
  ["mother_name_en", "mother_name_ar in Latin letters, the same way"],
  ["pob_ar", "the place of birth (مكان الولادة), in Arabic as printed"],
  ["pob_en", "pob_ar in English (the usual English name of the city or town)"],
  ["dob", "the date of birth (تاريخ الولادة) as YYYY-MM-DD"],
  ["gender", "\"male\" or \"female\" when the card says it (الجنس), else \"\""],
  ["civil_registry_office", "the civil registry office (الأمانة / أمانة السجل المدني), as printed"],
  ["civil_registry_number", "the registry entry number (القيد / رقم القيد), as printed"],
];
// أهداف الريل وبنية كل هدف — Gemini يختار واحداً من المحتوى ويرتّب الأفكار حسبه
const MOMENTS_GOALS = {
  "تعريف بمشروع":  "what the project is, then who it serves, then what they do there, then how to join or learn more",
  "قصة نجاح":      "the person and the challenge before, then the turning point, then the change and the result now",
  "دعوة للتسجيل":  "the need or the chance, then what is offered, then who it is for, then how and when to register",
  "أثر ونتائج":    "the need, then what was done, then the results and numbers, then what comes next",
  "تغطية فعالية":  "what the event is, then its key moments and statements, then the takeaway",
  "توعية ونصائح":  "the issue, then the key advice, then a closing message"
};
var voiceIdCache = null;       // يبقى طوال عمر نسخة الـWorker

function cors() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  };
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { ...cors(), "Content-Type": "application/json" },
  });
}

/* ---------- تشفير كلمات السر (PBKDF2 / Web Crypto) ---------- */
function buf2hex(buf) {
  return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}
function hex2buf(hex) {
  var a = new Uint8Array(hex.length / 2);
  for (var i = 0; i < a.length; i++) a[i] = parseInt(hex.substr(i * 2, 2), 16);
  return a;
}
async function hashPassword(password, saltHex) {
  var enc = new TextEncoder();
  var salt = saltHex ? hex2buf(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  var keyMaterial = await crypto.subtle.importKey("raw", enc.encode(password), { name: "PBKDF2" }, false, ["deriveBits"]);
  var bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: salt, iterations: 100000, hash: "SHA-256" }, keyMaterial, 256);
  return buf2hex(salt) + ":" + buf2hex(bits);
}
async function verifyPassword(password, stored) {
  var parts = (stored || "").split(":");
  if (parts.length !== 2) return false;
  var check = await hashPassword(password, parts[0]);
  var a = check, b = parts[0] + ":" + parts[1];
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// A shared secret compared in constant time: both sides hashed first, so neither length nor content leaks through timing
async function sameSecret(given, expected) {
  if (!given || !expected) return false;
  var enc = new TextEncoder();
  var a = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(given)));
  var b = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(expected)));
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/* ---------- الجلسات ---------- */
function makeToken() {
  return buf2hex(crypto.getRandomValues(new Uint8Array(32)));
}
async function getSessionUser(env, req) {
  var auth = req.headers.get("Authorization") || "";
  var token = auth.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  var row = await env.DB.prepare(
    "SELECT s.token, s.expires_at, u.email, u.role, u.project_id, u.photo FROM sessions s JOIN users u ON u.email=s.email WHERE s.token=?1"
  ).bind(token).first();
  if (!row) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    await env.DB.prepare("DELETE FROM sessions WHERE token=?1").bind(token).run();
    return null;
  }
  return { email: row.email, role: row.role, project_id: row.project_id, photo: row.photo || null, token: token };
}

/* ---------- المشاريع ---------- */
// جلب مشروع واحد بصيغة جاهزة للواجهة (مع تحليل brand_json)
async function getProject(env, projectId) {
  if (projectId === null || projectId === undefined) return null;
  var p = await env.DB.prepare(
    "SELECT id, name, slug, brand_json, template_type, status FROM projects WHERE id=?1"
  ).bind(projectId).first();
  if (!p) return null;
  var brand = {};
  try { brand = JSON.parse(p.brand_json || "{}"); } catch (e) {}
  return { id: p.id, name: p.name, slug: p.slug, template_type: p.template_type, status: p.status, brand: brand };
}

// معرّفات مشاريع مستخدم من جدول الربط
async function getUserProjectIds(env, email) {
  var rows = await env.DB.prepare("SELECT project_id FROM user_projects WHERE email=?1").bind(email).all();
  return (rows.results || []).map(function (r) { return r.project_id; });
}
// المشاريع المتاحة لمستخدم (owner/comms=الكل | admin/user=مجموعته)، بصيغة كاملة
async function getAccessibleProjects(env, email, role) {
  var rows;
  if (isGlobalRole(role)) {
    rows = await env.DB.prepare("SELECT id,name,slug,brand_json,template_type,status FROM projects ORDER BY id").all();
  } else {
    rows = await env.DB.prepare("SELECT p.id,p.name,p.slug,p.brand_json,p.template_type,p.status FROM projects p JOIN user_projects up ON up.project_id=p.id WHERE up.email=?1 ORDER BY p.id").bind(email).all();
  }
  return (rows.results || []).map(function (p) {
    var br = {}; try { br = JSON.parse(p.brand_json || "{}"); } catch (e) {}
    return { id: p.id, name: p.name, slug: p.slug, template_type: p.template_type, status: p.status, brand: br };
  });
}
// أسماء مشاريع مستخدم (مختصرة، لعرض القائمة)
async function getUserProjectsBrief(env, email, role) {
  if (isGlobalRole(role)) return [];
  var rows = await env.DB.prepare("SELECT p.id,p.name FROM projects p JOIN user_projects up ON up.project_id=p.id WHERE up.email=?1 ORDER BY p.id").bind(email).all();
  return (rows.results || []).map(function (p) { return { id: p.id, name: p.name }; });
}

// هل يملك المستخدم مشروعاً بهذا الـslug (جاهزاً)؟ — نفس قاعدة ظهور الأدوات بالواجهة
async function hasProjectSlug(env, user, slug) {
  var list = await getAccessibleProjects(env, user.email, user.role);
  return list.some(function (p) { return p.slug === slug && p.status === "ready"; });
}
/* ---------- Text Transcription: the files read by Gemini ----------
   Shared by the tool's page (/transcribe/images) and the API (/api/v1/transcribe).
   bytes: the files one after another, sizes and mimes: each one's length and type
   (an image or application/pdf). Returns {ok, images, texts, model, lite} or {error};
   the caller counts the use. */
async function transcribeRun(env, ctx, txKey, bytes, txSizes, txMimes, langCode, modeIn) {
  var txPdf = txMimes.indexOf("application/pdf") >= 0;
  var txLang = { "ara+eng": "Arabic and English", ara: "Arabic", eng: "English" }[langCode] || "Arabic and English";
  var txMode = ["text", "doc", "auto", "invoice"].indexOf(modeIn) >= 0 ? modeIn : "text";
  var txDocRules =txMode === "text" ? "" : txMode === "invoice" ?
"EVERY file is an invoice or receipt (for the accounting team). Besides 'text', fill:\n" +
"- 'invoice_date': the invoice's date exactly as printed (not reformatted); \"\" if there is none.\n" +
"- 'invoice_number': the invoice or receipt number exactly as printed, digits and letters as they are; \"\" if there is none.\n" +
"- 'details_en': IN ENGLISH, what the invoice is for — each item or service on its own line with its quantity when shown, like \"2 x A4 printer paper (box)\" or \"Generator maintenance — October\". Translate Arabic item names into plain English; keep brand and model names as they are. Only what the invoice lists; nothing invented.\n" +
"- 'total': the final amount to pay exactly as printed, with its currency (like \"1,250,000 SYP\" or \"450.00 USD\"); when several totals appear (before and after tax or discount), the final payable one.\n" +
"Unreadable: […].\n" :
    (txMode === "doc" ? "EVERY file is an identity card or official document (national ID front or back, passport, family booklet, student or work card, certificate, form): its kind is \"document\".\n"
                      : "Decide for each image: an identity card or official document (national ID front or back, passport, family booklet, student or work card, certificate, filled form) is kind \"document\"; anything else is kind \"text\".\n") +
"For a document: 'doc_type' names it in Arabic (like «بطاقة شخصية سورية — الوجه» or «جواز سفر»). 'fields' lists every labelled item on it, in the order it appears: 'label' is the field's name as printed (Arabic when the document has it, e.g. «الاسم», «اسم الأب», «اسم الأم», «تاريخ الولادة», «مكان الولادة», «الرقم الوطني»), or a short Arabic name when the value has no printed label; 'value' is exactly what is written there — names, dates and numbers digit for digit, never reformatted or guessed. Unreadable: […]. Leave out the document's title, emblems and printed headings. 'text' still holds the full transcription.\n" +
"For kind \"text\": 'fields' is [] and 'doc_type' is \"\".\n";
  var off = 0, parts = txSizes.map(function (n) { var b = bytes.slice(off, off + n); off += n; return b; });
  // Small batches go inline (no upload round trip, ~1 s saved); bigger ones through the
  // Files API, so the Worker never base64-encodes megabytes.
  var txInline = bytes.byteLength <= TRANSCRIBE_INLINE_BYTES, txT0 = Date.now();
  var ups = txInline ? [] : await Promise.all(parts.map(function (b, i) { return geminiUpload(txKey, b, txMimes[i], "text-transcription-" + (i + 1)); }));
  console.log("transcribe " + (txInline ? "inline" : "upload") + " " + parts.length + " image(s), " + Math.round(bytes.byteLength / 1024) + " KB: " + (Date.now() - txT0) + "ms");
  var txR;
  try {
    var bad = ups.filter(function (u) { return u.error; })[0];
    if (bad) return { error: bad.error.replace("الصوت", "الصورة") };
    var txParts = [];
    parts.forEach(function (b, i) {
      txParts.push({ text: "File " + (i + 1) + (txMimes[i] === "application/pdf" ? " (PDF):" : " (image):") },
        txInline ? { inline_data: { mime_type: txMimes[i], data: base64(b) } } : { file_data: { mime_type: txMimes[i], file_uri: ups[i].file.uri } });
    });
    txR = await geminiJSON(txKey, ["gemini-flash-latest", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-flash-lite-latest"], {
      system_instruction: { parts: [{ text:
"You transcribe the text in images and PDF files. Each numbered file is one entry in 'images', its 'n' the file's number; a PDF is one entry however many pages it has. For EACH file, in order, write all the text it contains exactly as written: the same language and spelling, no translation, no correction, no summary, nothing added. The text is mostly in " + txLang + ".\n" +
"Keep the reading order (Arabic right to left, then top to bottom; columns one after another), the line breaks and the paragraphs. Headings and list items go on their own lines. A table is one line per row, its cells separated by ' | '.\n" +
"Keep Arabic letters, diacritics and digits as they appear. Mark a word you cannot read as […]. If an image has no text, its text is \"\".\n" +
"Numbers: copy every number digit by digit in the digits the image uses, keeping every zero (also leading and trailing ones) and the digits' order; count the digits of each number before writing it.\n" +
txDocRules +
(txPdf ? "For a PDF, transcribe every page in order; before each page after the first, put a line of its own reading exactly: — صفحة N — (with the page number for N, no quotation marks). For a document or invoice that runs over several pages, read its fields from all of them.\n" : "") +
"Return ONLY JSON: one entry per file in 'images', covering all " + parts.length + " files." }] },
      contents: [{ role: "user", parts: txParts }],
      // no thinking: copying text needs none, and it was most of the wait (9.4 s of 12 for one card)
      generationConfig: { temperature: 0, maxOutputTokens: txPdf ? 65536 : 32768, thinkingConfig: { thinkingBudget: 0 }, responseMimeType: "application/json",
        // the full picture, not a downsampled one: the Arabic-Indic zero is a dot that a lower resolution loses
        mediaResolution: "MEDIA_RESOLUTION_HIGH",
        responseSchema: {
        type: "OBJECT", required: ["images"], properties: { images: { type: "ARRAY", items: txMode === "text"
          ? { type: "OBJECT", required: ["n", "text"], properties: { n: { type: "INTEGER" }, text: { type: "STRING" } } }
          : txMode === "invoice"
          ? { type: "OBJECT", required: ["n", "invoice_date", "invoice_number", "details_en", "total", "text"], propertyOrdering: ["n", "invoice_date", "invoice_number", "details_en", "total", "text"], properties: {
              n: { type: "INTEGER" }, invoice_date: { type: "STRING" }, invoice_number: { type: "STRING" }, details_en: { type: "STRING" }, total: { type: "STRING" }, text: { type: "STRING" } } }
          : { type: "OBJECT", required: ["n", "kind", "doc_type", "fields", "text"], propertyOrdering: ["n", "kind", "doc_type", "fields", "text"], properties: {
              n: { type: "INTEGER" }, kind: { type: "STRING", enum: ["text", "document"] }, doc_type: { type: "STRING" },
              fields: { type: "ARRAY", items: { type: "OBJECT", required: ["label", "value"], properties: { label: { type: "STRING" }, value: { type: "STRING" } } } },
              text: { type: "STRING" } } } } } } }
    }, "transcribe-images-" + txMode);
  } finally { ups.forEach(function (u) { geminiDelete(txKey, ctx, u.file); }); }
  if (txR.error) return { error: txR.error };
  var images = parts.map(function () { return { text: "", kind: "text", docType: "", fields: [] }; });
  ((txR.data && txR.data.images) || []).forEach(function (x) {
    var n = Math.round(Number(x && x.n)); if (!(n >= 1 && n <= images.length)) return;
    if (txMode === "invoice") {   // the four fields accounting asked for, always present and in this order
      images[n - 1] = { text: String(x.text || "").slice(0, 200000), kind: "document", docType: "فاتورة",
        fields: INVOICE_FIELDS.map(function (f) { return { label: f[0], value: String(x[f[1]] || "").trim().slice(0, 2000) }; }) };
      return;
    }
    var fields = (Array.isArray(x.fields) ? x.fields : []).slice(0, 60).map(function (f) {
      return { label: String(f && f.label || "").trim().slice(0, 80), value: String(f && f.value || "").trim().slice(0, 400) };
    }).filter(function (f) { return f.label || f.value; });
    var doc = txMode !== "text" && x.kind === "document" && fields.length > 0;
    images[n - 1] = { text: String(x.text || "").slice(0, 200000), kind: doc ? "document" : "text", docType: doc ? String(x.doc_type || "").trim().slice(0, 80) : "", fields: doc ? fields : [] };
  });
  // lite: the main model was busy or over its daily quota and the lighter one read these — less exact, digits above all
  return { ok: true, images: images, texts: images.map(function (im) { return im.text; }), model: txR.model, lite: /lite/.test(txR.model || "") };
}

/* ---------- API keys (api_keys): one per outside site; only the key's SHA-256 is stored ---------- */
async function apiClient(env, request) {
  var m = /^Bearer\s+(\S{20,200})$/.exec(request.headers.get("Authorization") || "");
  if (!m) return null;
  var h = buf2hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(m[1])));
  var row = await env.DB.prepare("SELECT name, daily_max FROM api_keys WHERE hash=?1 AND active=1").bind(h).first();
  return row ? { name: row.name, daily_max: Number(row.daily_max) || 0 } : null;
}
// A file's type as Gemini reads it, from its stated type or else its name; "" for any other file
function apiMime(f) {
  var t = String(f.type || "").toLowerCase(), n = String(f.name || "").toLowerCase();
  if (t === "image/jpg") t = "image/jpeg";
  if (["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"].indexOf(t) >= 0) return t;
  var ext = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif", pdf: "application/pdf" }[n.split(".").pop()];
  return ext || "";
}

/* ---------- Business Card Maker: the staff sheet ----------
   The Google Sheet of staff, read as CSV from the link in STAFF_SHEET_URL (a
   secret: whoever has the link reads the sheet). Only what a card needs leaves
   here: Name, Position, City, E-mail and the phone (HC Mobile, else Mobile).
   Read at most every five minutes. */
var staffCache = { at: 0, rows: null };
var CARD_STREET = { aleppo: "Al Villat Street" };   // the office's street, by city; editable on the card
function parseCSV(text) {
  var rows = [], row = [], cell = "", q = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
async function staffRows(env) {
  if (!env.STAFF_SHEET_URL) return null;
  if (staffCache.rows && Date.now() - staffCache.at < 300000) return staffCache.rows;
  var r = await fetch(env.STAFF_SHEET_URL, { redirect: "follow" });
  if (!r.ok) throw new Error("تعذّر قراءة جدول الموظفين (" + r.status + ")");
  var all = parseCSV(await r.text()), head = (all.shift() || []).map(function (h) { return String(h).trim().toLowerCase(); });
  function col(names) { for (var i = 0; i < names.length; i++) { var k = head.indexOf(names[i]); if (k >= 0) return k; } return -1; }
  var c = { name: col(["name"]), title: col(["position"]), city: col(["city"]), email: col(["e-mail", "email"]), hc: col(["hc mobile"]), mob: col(["mobile"]) };
  if (c.email < 0 || c.name < 0) throw new Error("جدول الموظفين ما فيه عمود Name أو E-mail");
  function at(row, k) { return k >= 0 ? String(row[k] || "").replace(/\s+/g, " ").trim() : ""; }
  var rows = all.map(function (row) {
    var city = at(row, c.city), key = city.toLowerCase();
    return { name: at(row, c.name), title: at(row, c.title), phone: at(row, c.hc) || at(row, c.mob), city: city ? city[0].toUpperCase() + city.slice(1) : "",
             street: CARD_STREET[key] || "", email: at(row, c.email).toLowerCase() };
  }).filter(function (x) { return x.email && x.name; });
  staffCache = { at: Date.now(), rows: rows };
  return rows;
}
function cardOf(row) { return row ? { name: row.name, title: row.title, phone: row.phone, city: row.city, street: row.street, email: row.email } : null; }

async function usedToday(env, email, kind) {
  var since = new Date(Date.now() - 86400000).toISOString().replace("T", " ").slice(0, 19);
  var row = await env.DB.prepare("SELECT COUNT(*) AS c FROM ai_usage WHERE email=?1 AND kind=?2 AND at>?3").bind(email, kind, since).first();
  return (row && row.c) || 0;
}

/* ---------- ElevenLabs: صوت مازن لاوند ----------
   ELEVENLABS_VOICE_ID (اختياري) يتجاوز البحث. وإلا: أصوات الحساب أولاً، ثم مكتبة
   الأصوات المشتركة — وإن وُجد هناك يُضاف إلى أصوات الحساب مرة واحدة (شرط ElevenLabs
   لاستعماله عبر الـAPI). */
function pickVoice(list, nameOf) {
  var hits = (list || []).filter(function (v) { return String(nameOf(v) || "").toLowerCase().indexOf(VOICE_NAME) >= 0; });
  return hits.filter(function (v) { return String(nameOf(v)).toLowerCase().indexOf(VOICE_NAME_FULL) >= 0; })[0] || hits[0] || null;
}
async function findVoiceId(env) {
  if (env.ELEVENLABS_VOICE_ID) return env.ELEVENLABS_VOICE_ID;
  if (voiceIdCache) return voiceIdCache;
  var h = { "xi-api-key": env.ELEVENLABS_API_KEY };
  var mine = await fetch("https://api.elevenlabs.io/v2/voices?page_size=100&search=" + encodeURIComponent(VOICE_NAME), { headers: h });
  if (mine.ok) {
    var md = await mine.json(), mv = pickVoice(md.voices, function (v) { return v.name; });
    if (mv) return (voiceIdCache = mv.voice_id);
  }
  var shared = await fetch("https://api.elevenlabs.io/v1/shared-voices?page_size=50&search=" + encodeURIComponent(VOICE_NAME_FULL), { headers: h });
  if (!shared.ok) return null;
  var sd = await shared.json(), sv = pickVoice(sd.voices, function (v) { return v.name; });
  if (!sv) return null;
  var add = await fetch("https://api.elevenlabs.io/v1/voices/add/" + encodeURIComponent(sv.public_owner_id) + "/" + encodeURIComponent(sv.voice_id), {
    method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: JSON.stringify({ new_name: sv.name })
  });
  if (!add.ok) return null;
  var ad = await add.json();
  return (voiceIdCache = ad.voice_id || sv.voice_id);
}

/* ---------- قواعد الصلاحيات ---------- */
/* ---------- Gemini: one JSON answer ----------
   Reels Gen calls Gemini on a key of its own (REELS_GEMINI_KEY, a separate
   free Google project, so its daily quota is not shared with the other tools),
   and on GEMINI_API_KEY until that secret is set. */
function reelsKey(env) { return env.REELS_GEMINI_KEY || env.GEMINI_API_KEY; }
// Text Transcription: a key of its own when TRANSCRIBE_GEMINI_KEY is set, else the Reels one.
function transcribeKey(env) { return env.TRANSCRIBE_GEMINI_KEY || reelsKey(env); }
/* Retries when Gemini is busy and falls back along the given models. A model
   that rejects the request outright (400) is asked again with less: first
   without the thinking and output-length settings, then without the strict
   schema (written into the instructions instead) — the lighter models refuse
   some of these. What a model needed is remembered for the Worker's lifetime,
   so later calls do not spend a request finding out again. Returns {data}
   (the parsed JSON) or {error} (a message for the user). */
var geminiLenient = {};   // model → 1 (no thinking / output settings) or 2 (no schema either)
function geminiSoften(body, level) {
  if (!level || !body.generationConfig) return body;
  var gc = Object.assign({}, body.generationConfig), sys = body.system_instruction;
  delete gc.thinkingConfig; delete gc.maxOutputTokens; delete gc.mediaResolution;
  if (level >= 2 && gc.responseSchema) {
    var schema = gc.responseSchema; delete gc.responseSchema;
    sys = { parts: [{ text: (sys ? sys.parts[0].text : "") + "\nThe JSON must follow this schema exactly: " + JSON.stringify(schema) }] };
  }
  return Object.assign({}, body, { generationConfig: gc, system_instruction: sys });
}
async function geminiJSON(key, models, body, label) {
  var r = null, d = null, overQuota = false, used = "";
  async function call(model) {
    var level = geminiLenient[model] || 0, t0 = Date.now();
    r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + key,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(geminiSoften(body, level)) });
    d = await r.json();
    console.log("gemini " + (label || "") + " " + model + (level ? " (lenient " + level + ")" : "") + " " + r.status + " " + (Date.now() - t0) + "ms" + (r.ok ? "" : ": " + JSON.stringify(d && d.error || d).slice(0, 1500)));
    if (r.status === 429) overQuota = true;
    if (r.status === 400 && level < 2 && body.generationConfig) { geminiLenient[model] = level + 1; return call(model); }
  }
  for (var i = 0; i < models.length; i++) {
    if (i) await new Promise(function (res) { setTimeout(res, 600 * i); });   // short: a busy model rarely clears in a second or two, and the next try may be another model
    try { await call(models[i]); } catch (e) { console.log("gemini " + (label || "") + " " + models[i] + " failed: " + (e && e.message)); r = null; d = null; continue; }
    if (r.ok) used = models[i];
    if (r.ok || r.status === 401 || r.status === 403 || r.status === 404) break;   // anything else (busy, over quota, rejected) tries the next model
  }
  if (!r) return { error: "تعذّر الاتصال بـ Gemini" };
  if (!r.ok) return { error: overQuota && r.status !== 400 ? "خلص الحد اليومي المجاني لـ Gemini، والنموذج البديل مضغوط — جرّب بعد شوي أو بكرا"
                           : r.status === 503 ? "Gemini مضغوط حالياً — جرّب بعد دقيقة"
                           : ((d && d.error && d.error.message) || "فشل طلب Gemini") };
  var out = ""; try { out = d.candidates[0].content.parts[0].text || ""; } catch (e) {}
  out = out.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");   // a lenient answer may come fenced
  try { return { data: JSON.parse(out), model: used }; } catch (e) { return { error: "ردّ Gemini غير صالح" }; }   // model: which one answered (a fallback reads less well)
}
/* The same request as geminiJSON, but Gemini streams its answer (SSE) while it
   writes it: a long transcript takes minutes, and a request that sends nothing
   back for about two minutes is cut off on the way. Main model only, two tries
   when it is busy. Returns {data, model} or {error}. */
async function geminiStreamJSON(key, model, body, label) {
  var last = "";
  for (var i = 0; i < 2; i++) {
    if (i) await new Promise(function (res) { setTimeout(res, 3000); });
    var t0 = Date.now(), r;
    try {
      r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":streamGenerateContent?alt=sse&key=" + key,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch (e) { console.log("gemini-stream " + label + " " + model + " fetch failed: " + (e && e.message)); last = "تعذّر الاتصال بـ Gemini"; continue; }
    if (!r.ok) {
      var d = await r.json().catch(function () { return null; });
      console.log("gemini-stream " + label + " " + model + " " + r.status + " " + (Date.now() - t0) + "ms: " + JSON.stringify(d && d.error || d).slice(0, 1500));
      last = r.status === 503 ? "Gemini مضغوط حالياً — جرّب بعد دقيقة" : r.status === 429 ? "خلص الحد اليومي المجاني لـ Gemini — جرّب بكرا" : ((d && d.error && d.error.message) || "فشل طلب Gemini");
      if (r.status === 503 || r.status === 500) continue;
      return { error: last };
    }
    var reader = r.body.getReader(), dec = new TextDecoder(), buf = "", out = "", finish = "";
    try {
      for (;;) {
        var ch = await reader.read(); if (ch.done) break;
        buf += dec.decode(ch.value, { stream: true });
        var lines = buf.split("\n"); buf = lines.pop();
        lines.forEach(function (l) {
          if (l.indexOf("data:") !== 0) return;
          try {
            var ev = JSON.parse(l.slice(5)), c = ev.candidates && ev.candidates[0];
            if (c && c.content && c.content.parts) c.content.parts.forEach(function (p) { if (p.text) out += p.text; });
            if (c && c.finishReason) finish = c.finishReason;
          } catch (e) {}
        });
      }
    } catch (e) { console.log("gemini-stream " + label + " " + model + " broke after " + (Date.now() - t0) + "ms: " + (e && e.message)); last = "انقطع ردّ Gemini بالنص"; continue; }
    console.log("gemini-stream " + label + " " + model + " 200 " + (Date.now() - t0) + "ms, " + out.length + " chars, " + finish);
    try { return { data: JSON.parse(out), model: model, finish: finish }; }
    catch (e) { return { error: finish === "MAX_TOKENS" ? "التفريغ طال أكتر من الحد — جزء أقصر بيمشي" : "ردّ Gemini غير صالح", finish: finish }; }
  }
  return { error: last || "تعذّر الاتصال بـ Gemini" };
}

/* Magnific (Nano Banana Pro، 1K): صورة من برومبت ثابت مع صورة مرجعية. المرجع يُحفظ مؤقتاً
   (/tmp-img) لأن Magnific يقرأه من رابط عام فقط، ثم يُسأل عن المهمة حتى تكتمل.
   يرجع {ok, image: data URL} أو {error}. */
async function magnificRun(env, origin, email, prompt, mime, data, aspect) {
  var H = { "Content-Type": "application/json", "x-magnific-api-key": String(env.MAGNIFIC_API_KEY).trim() };   // a pasted key often brings a newline along
  await env.DB.prepare("DELETE FROM tmp_images WHERE at<datetime('now','-10 minutes')").run();
  var rsId = makeToken();
  await env.DB.prepare("INSERT INTO tmp_images (id, mime, data) VALUES (?1, ?2, ?3)").bind(rsId, mime, data).run();
  function magErr(st, d) {
    var msg = (d && (d.message || (d.error && (d.error.message || d.error)) || d.detail)) || "";
    return st === 401 ? "مفتاح Magnific غير صالح" : st === 402 || /credit/i.test(String(msg)) ? "رصيد Magnific ما بيكفي" :
           st === 429 ? "Magnific مضغوط حالياً — جرّب بعد دقيقة" : "Magnific: " + (String(msg).slice(0, 160) || "HTTP " + st);
  }
  try {
    var st = await fetch(MAGNIFIC_API, { method: "POST", headers: H, body: JSON.stringify({
      prompt: prompt, reference_images: [{ image: origin + "/tmp-img/" + rsId, mime_type: mime }], aspect_ratio: aspect, resolution: "1K" }) });
    var sd = await st.json().catch(function () { return {}; });
    console.log("magnific start " + st.status + " " + JSON.stringify(sd).slice(0, 600));
    if (!st.ok) return { error: magErr(st.status, sd) };
    var task = sd.data && sd.data.task_id;
    if (!task) return { error: "Magnific ما رجّع رقم مهمة" };
    await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'magnific', datetime('now'))").bind(email).run();
    // The task runs on Magnific's side: ask every few seconds. Its own path first; the
    // list of all tasks as a fallback (the docs only describe that one for sure).
    var urls = null, t0 = Date.now(), last = "";
    while (Date.now() - t0 < 180000) {
      await new Promise(function (r) { setTimeout(r, 4000); });
      var g = await fetch(MAGNIFIC_API + "/" + task, { headers: H }), gd = await g.json().catch(function () { return {}; });
      var item = g.ok ? gd.data : null;
      if (!g.ok && g.status === 404) {
        var l = await fetch(MAGNIFIC_API, { headers: H }), ld = await l.json().catch(function () { return {}; });
        item = (Array.isArray(ld.data) ? ld.data : []).filter(function (x) { return x && x.task_id === task; })[0] || null;
      }
      if (!item) { last = "HTTP " + g.status; continue; }
      last = item.status;
      if (item.status === "COMPLETED") { urls = item.generated || []; break; }
      if (item.status === "FAILED") { console.log("magnific failed " + JSON.stringify(item).slice(0, 600)); return { error: "Magnific ما قدر يولّد الصورة" }; }
    }
    console.log("magnific " + task + " " + last + " after " + (Date.now() - t0) + "ms");
    if (!urls) return { error: "Magnific طوّل كتير (" + last + ") — جرّب مرة تانية" };
    if (!urls.length) return { error: "Magnific ما رجّع صورة" };
    var im = await fetch(urls[0]);
    if (!im.ok) return { error: "تعذّر تنزيل الصورة من Magnific" };
    return { ok: true, image: "data:" + (im.headers.get("content-type") || "image/png").split(";")[0] + ";base64," + base64(await im.arrayBuffer()) };
  } finally {
    await env.DB.prepare("DELETE FROM tmp_images WHERE id=?1").bind(rsId).run();
  }
}

/* A long answer (a minute or two of Gemini) as a stream: the response starts
   at once and a space goes out every few seconds until the JSON follows, so
   nothing on the way gives up on the request and sends it again (which would
   run it — and spend the quota — twice). Errors travel in the JSON, with 200. */
function slowJSON(work) {
  var ts = new TransformStream(), w = ts.writable.getWriter(), enc = new TextEncoder();
  w.write(enc.encode(" ")).catch(function () {});
  var tick = setInterval(function () { w.write(enc.encode(" ")).catch(function () {}); }, 4000);
  (async function () {
    var out; try { out = await work(); } catch (e) { out = { error: "خطأ بالخادم: " + (e && e.message || e) }; }
    clearInterval(tick);
    try { await w.write(enc.encode(JSON.stringify(out))); await w.close(); } catch (e) {}
  })();
  return new Response(ts.readable, { status: 200, headers: { ...cors(), "Content-Type": "application/json", "Cache-Control": "no-store" } });
}

/* ---------- Reels Gen: speech summaries (shared by /reels/moments and /reels/critique) ---------- */
// Upload audio to Gemini's Files API and wait until it can be read. Returns {file} or {error};
// the caller deletes the file (geminiDelete) as soon as it is done with it.
async function geminiUpload(key, bytes, mime, name) {
  var gk = "?key=" + key, gBase = "https://generativelanguage.googleapis.com";
  var st = await fetch(gBase + "/upload/v1beta/files" + gk, { method: "POST",
    headers: { "X-Goog-Upload-Protocol": "resumable", "X-Goog-Upload-Command": "start", "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
               "X-Goog-Upload-Header-Content-Type": mime, "Content-Type": "application/json" },
    body: JSON.stringify({ file: { display_name: name } }) });
  var url = st.ok && st.headers.get("x-goog-upload-url");
  if (!url) return { error: "تعذّر رفع الصوت لـ Gemini" };
  var fr = await fetch(url, { method: "POST", headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" }, body: bytes });
  var file = fr.ok ? ((await fr.json()).file || null) : null;
  if (!file || !file.name) return { error: "تعذّر رفع الصوت لـ Gemini" };
  for (var i = 0; i < 40 && file.state === "PROCESSING"; i++) {   // audio is usually ready at once
    await new Promise(function (r) { setTimeout(r, 1500); });
    file = await (await fetch(gBase + "/v1beta/" + file.name + gk)).json();
  }
  if (file.state !== "ACTIVE") return { error: "Gemini ما قدر يقرأ الصوت", file: file };
  return { file: file };
}
function base64(buf) {   // in 32 KB slices: one String.fromCharCode call per slice stays within the argument limit
  var b = new Uint8Array(buf), s = "";
  for (var i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768));
  return btoa(s);
}
function geminiDelete(key, ctx, file) {   // the audio does not stay with Google
  if (file && file.name) ctx.waitUntil(fetch("https://generativelanguage.googleapis.com/v1beta/" + file.name + "?key=" + key, { method: "DELETE" }).catch(function () {}));
}
// Body: [4-byte JSON length][JSON][Ogg Opus audio]
function splitAudioBody(buf) {
  if (buf.byteLength < 8 || buf.byteLength > MOMENTS_MAX_BYTES) return null;
  var len = new DataView(buf).getUint32(0), meta;
  try { meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))); } catch (e) { return null; }
  return { meta: meta, audio: buf.slice(4 + len) };
}
function momentsSegs(meta) {
  return (Array.isArray(meta.segments) ? meta.segments : []).slice(0, MOMENTS_MAX_SEGS).map(function (s) { return [Number(s[0]) || 0, Number(s[1]) || 0]; });
}
// The transcript as the editor reads it: number [start-end, length] words
function momentsLines(segs, text) {
  return text.map(function (t, i) { return t ? (i + 1) + " [" + segs[i][0].toFixed(1) + "-" + segs[i][1].toFixed(1) + ", " + (segs[i][1] - segs[i][0]).toFixed(1) + "s] " + t : ""; }).filter(Boolean);
}
function momentsRuns(list, segs, text) {
  return (list || []).map(function (m) {
    return { from: Math.round(Number(m && m.from)), to: Math.round(Number(m && m.to)), why: String(m && m.why || "").trim().slice(0, 60) };
  }).filter(function (m) {
    if (!(m.from >= 1 && m.to >= m.from && m.to <= segs.length && text[m.from - 1] && text[m.to - 1])) return false;
    for (var k = m.from; k <= m.to; k++) if (text[k - 1] == null) return false;   // never across a segment left out (another reel's) — "" is a silence, null is taken
    return true;
  }).slice(0, 20);
}
function momentsSecs(runs, segs) { return runs.reduce(function (s, m) { return s + segs[m.to - 1][1] - segs[m.from - 1][0]; }, 0); }
function momentsRules(lo, room) {
  return "RULES for moments:\n" +
"- Each run is ONE COMPLETE, CLEAR THOUGHT that makes sense on its own. It starts where a sentence starts and ends where a sentence ends: never cut a sentence, never leave a thought unfinished. If a sentence spans several segments, include all of them.\n" +
"- A run must not lean on words outside it: if it opens with a word that points back (them, this, that, so, and, also, هم، هاد، هيك، لأنو، و…), start the run earlier so the listener knows what it refers to — or choose another run.\n" +
"- Usually 2 to 5 runs, each 7 to 20 seconds (start of 'from' to end of 'to'). NEVER shorter than 7 seconds: one short sentence alone does not get an idea across, so take in the sentences right before or after it that complete its idea, or choose another run. Together they last between " + lo + " and " + room + " seconds: fill that time, never go over " + room + ".\n" +
"- Follow the goal's structure; the order may differ from the video's. The first run is a strong, self-contained opening that makes people keep watching. If the video ends with a call to action (how to join or register), the reel ends with it.\n" +
"- Leave out greetings, thanks, self-introductions (unless they are the point), filler (um, so, okay), checks of the microphone, repeated ideas and false starts — do not keep them inside a run either: end the run before them or start it after them.\n" +
"- 'why' is 2 to 6 Arabic words on the run's role in the structure (like «افتتاحية قوية» or «النتيجة»).\n" +
"- Use only numbers from the transcript, and choose from what is written there.\n";
}
var MOMENTS_RUNS_SCHEMA = { type: "ARRAY", items: { type: "OBJECT", required: ["from", "to", "why"], propertyOrdering: ["from", "to", "why"],
  properties: { from: { type: "INTEGER" }, to: { type: "INTEGER" }, why: { type: "STRING" } } } };
var CRITIC_KINDS = ["cut_start", "cut_end", "missing_context", "unclear", "weak", "filler", "order", "off_topic"];

function canManage(role) { return role === "owner" || role === "admin" || role === "comms"; }
function isGlobalRole(role) { return role === "owner" || role === "comms"; } // وصول شامل لكل المشاريع
function rolesVisibleTo(role) {
  if (role === "owner") return ROLES;                 // يرى الجميع
  if (role === "comms") return ["user", "admin"];     // Comms يدير الـ users والـ admins
  if (role === "admin") return ["user"];              // Admin يرى الـ users فقط
  return [];
}
// هل يملك هذا الدور صلاحية إدارة (تعديل/حذف) دور الهدف؟
// owner: الكل عدا owner | comms: user + admin | admin: user
function canTarget(actorRole, targetRole) {
  if (targetRole === "owner") return false;
  if (targetRole === "comms") return actorRole === "owner";
  if (targetRole === "admin") return actorRole === "owner" || actorRole === "comms";
  if (targetRole === "user")  return actorRole === "owner" || actorRole === "admin" || actorRole === "comms";
  return false;
}
function canAssign(actorRole, targetRole) {
  if (actorRole === "owner") return ["user", "admin", "comms"].indexOf(targetRole) >= 0;
  if (actorRole === "admin" || actorRole === "comms") return targetRole === "user";
  return false;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method === "OPTIONS") return new Response(null, { headers: cors() });
    var url = new URL(request.url);
    var path = url.pathname.replace(/\/+$/, "");

    try {
      /* ---- 0) فحص صحة ---- */
      if (request.method === "GET" && (path === "" || path === "/health")) {
        return json({ ok: true, service: "studyzone-auth", version: 4 });
      }

      /* ---- 1) إنشاء أول Owner (مرة واحدة، محمي بسر) ---- */
      if (request.method === "POST" && path === "/setup-owner") {
        var s = await request.json();
        if (!env.SETUP_SECRET || s.secret !== env.SETUP_SECRET) return json({ error: "سر الإعداد غير صحيح" }, 403);
        var existing = await env.DB.prepare("SELECT COUNT(*) AS c FROM users WHERE role='owner'").first();
        if (existing && existing.c > 0) return json({ error: "يوجد Owner مسبقاً" }, 409);
        var email = (s.email || "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "إيميل غير صالح" }, 400);
        if ((s.password || "").length < 6) return json({ error: "كلمة السر 6 أحرف على الأقل" }, 400);
        var ph = await hashPassword(s.password);
        // المالك بلا مشروع (project_id = NULL) = وصول شامل
        await env.DB.prepare("INSERT INTO users (email,password,role,project_id) VALUES (?1,?2,'owner',NULL)").bind(email, ph).run();
        return json({ ok: true, message: "تم إنشاء حساب المالك" });
      }

      /* ---- 1ب) تغيير إيميل المالك (محمي بسر الإعداد) ---- */
      if (request.method === "POST" && path === "/change-owner-email") {
        var ce = await request.json();
        if (!env.SETUP_SECRET || ce.secret !== env.SETUP_SECRET) return json({ error: "سر الإعداد غير صحيح" }, 403);
        var newEmail = (ce.new_email || "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) return json({ error: "إيميل غير صالح" }, 400);
        var owner = await env.DB.prepare("SELECT email FROM users WHERE role='owner' LIMIT 1").first();
        if (!owner) return json({ error: "لا يوجد Owner" }, 404);
        var clash = await env.DB.prepare("SELECT email FROM users WHERE email=?1 AND role!='owner'").bind(newEmail).first();
        if (clash) return json({ error: "هذا الإيميل مستخدم لحساب آخر" }, 409);
        await env.DB.prepare("UPDATE users SET email=?1 WHERE role='owner'").bind(newEmail).run();
        await env.DB.prepare("DELETE FROM sessions WHERE email=?1").bind(owner.email).run();
        return json({ ok: true, message: "تم تغيير إيميل المالك", new_email: newEmail });
      }

      /* ---- 2) تسجيل الدخول ---- */
      if (request.method === "POST" && path === "/login") {
        var b = await request.json();
        var em = (b.email || "").trim().toLowerCase();
        var ip = request.headers.get("CF-Connecting-IP") || "";

        // تحديد المحاولات: يُفحص قبل التحقق من كلمة السر، فلا يُستهلك أي عمل
        // تشفيري على المحاولات المحجوبة. النافذة 15 دقيقة.
        var since = new Date(Date.now() - LOGIN_WINDOW_MIN * 60000).toISOString().replace("T", " ").slice(0, 19);
        var att = await env.DB.prepare(
          "SELECT (SELECT COUNT(*) FROM login_attempts WHERE email=?1 AND at>?3) AS by_email," +
          "       (SELECT COUNT(*) FROM login_attempts WHERE ip=?2 AND ip!='' AND at>?3) AS by_ip"
        ).bind(em, ip, since).first();
        if (att && (att.by_email >= LOGIN_MAX_EMAIL || att.by_ip >= LOGIN_MAX_IP)) {
          return json({ error: "محاولات كثيرة. حاول بعد " + LOGIN_WINDOW_MIN + " دقيقة." }, 429);
        }

        var u = await env.DB.prepare("SELECT email,password,role,project_id,photo FROM users WHERE email=?1").bind(em).first();
        if (!u || !(await verifyPassword(b.password || "", u.password))) {
          await env.DB.prepare("INSERT INTO login_attempts (email,ip) VALUES (?1,?2)").bind(em, ip).run();
          return json({ error: "الإيميل أو كلمة السر غير صحيحة" }, 401);
        }
        // نجاح: امسح سجل المحاولات لهذا الحساب، ونظّف القديم
        await env.DB.prepare("DELETE FROM login_attempts WHERE email=?1").bind(em).run();
        await env.DB.prepare("DELETE FROM login_attempts WHERE at < datetime('now','-1 day')").run();

        var token = makeToken();
        var days = b.remember ? 30 : 1;
        var exp = new Date(Date.now() + days * 86400000).toISOString();
        await env.DB.prepare("INSERT INTO sessions (token,email,expires_at) VALUES (?1,?2,?3)").bind(token, u.email, exp).run();
        var accProjs = await getAccessibleProjects(env, u.email, u.role);
        return json({ ok: true, token: token, user: { email: u.email, role: u.role, project_id: u.project_id, photo: u.photo || null }, projects: accProjs, project: accProjs[0] || null });
      }

      /* ---- 3) الجلسة الحالية ---- */
      if (request.method === "GET" && path === "/me") {
        var me = await getSessionUser(env, request);
        if (!me) return json({ error: "غير مسجّل دخول" }, 401);
        var meProjs = await getAccessibleProjects(env, me.email, me.role);
        return json({ ok: true, user: { email: me.email, role: me.role, project_id: me.project_id, photo: me.photo }, projects: meProjs, project: meProjs[0] || null });
      }

      /* ---- 3أ) Business Card Maker: the card's details from the staff sheet ----
         GET /cards/me: the signed-in person's row (by their own session email), and
         for the Owner and the Comms Manager the staff names and emails to pick from.
         GET /cards/staff?email=: one person's row, for the Owner and the Comms Manager.
         {ok, configured, card|null, staff?}; configured is false while STAFF_SHEET_URL is unset. */
      if (request.method === "GET" && (path === "/cards/me" || path === "/cards/staff")) {
        var bcU = await getSessionUser(env, request);
        if (!bcU) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, bcU, "business-card"))) return json({ error: "لا صلاحية" }, 403);
        var bcAll = isGlobalRole(bcU.role);
        if (path === "/cards/staff" && !bcAll) return json({ error: "لا صلاحية" }, 403);
        var bcRows;
        try { bcRows = await staffRows(env); } catch (e) { return json({ error: e.message || "تعذّر قراءة جدول الموظفين" }, 502); }
        if (!bcRows) return json({ ok: true, configured: false, card: null });
        var bcWho = path === "/cards/me" ? bcU.email : String(url.searchParams.get("email") || "");
        var bcRow = bcRows.filter(function (x) { return x.email === bcWho.trim().toLowerCase(); })[0];
        var bcOut = { ok: true, configured: true, card: cardOf(bcRow) };
        if (path === "/cards/me" && bcAll) bcOut.staff = bcRows.map(function (x) { return { name: x.name, email: x.email }; })
          .sort(function (a, b) { return a.name.localeCompare(b.name); });
        return json(bcOut);
      }

      /* ---- 3ب) الصورة الشخصية ----
         الإيميل يُؤخذ من الجلسة لا من جسم الطلب، فلا يمكن لمستخدم تعديل صورة غيره.
         الواجهة تصغّر الصورة إلى 256×256 (~8KB)؛ الحد هنا حماية من طلب مباشر. */
      if (request.method === "POST" && path === "/me/photo") {
        var pu = await getSessionUser(env, request);
        if (!pu) return json({ error: "غير مسجّل دخول" }, 401);
        var pb = await request.json();
        var photo = String((pb && pb.photo) || "");
        if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(photo)) {
          return json({ error: "صيغة الصورة غير مدعومة" }, 400);
        }
        if (photo.length > 300 * 1024) return json({ error: "حجم الصورة كبير جداً" }, 413);
        await env.DB.prepare("UPDATE users SET photo=?1 WHERE email=?2").bind(photo, pu.email).run();
        return json({ ok: true, photo: photo });
      }

      // POST وليس DELETE لأن cors() يسمح بـ GET/POST/OPTIONS فقط
      if (request.method === "POST" && path === "/me/photo/delete") {
        var pd = await getSessionUser(env, request);
        if (!pd) return json({ error: "غير مسجّل دخول" }, 401);
        await env.DB.prepare("UPDATE users SET photo=NULL WHERE email=?1").bind(pd.email).run();
        return json({ ok: true });
      }

      /* ---- 4) تسجيل خروج ---- */
      if (request.method === "POST" && path === "/logout") {
        var me2 = await getSessionUser(env, request);
        if (me2) {
          await env.DB.prepare("DELETE FROM sessions WHERE token=?1").bind(me2.token).run();
          await env.DB.prepare("UPDATE presence SET ended=1 WHERE email=?1 AND ended=0").bind(me2.email).run();   // offline at once
        }
        return json({ ok: true });
      }

      /* ---- 4ب) التواجد: مين فاتح الموقع وعلى أي أداة ----
         presence.js بكل صفحة بيبعت نبضة كل دقيقة طالما التاب ظاهرة: {visit, tool}. الزيارة
         سطر بجدول presence (من started_at لآخر نبضة last_seen)، وبتسكّر (ended=1) لما تنخفى
         التاب أو تنسكّر أو عند تسجيل الخروج. التوكن ممكن ييجي بالجسم لأن sendBeacon ما بيبعت هيدر.
         أونلاين = نبضة آخر دقيقتين بزيارة مفتوحة. */
      if (request.method === "POST" && path === "/presence") {
        var prIn = null;
        try { prIn = JSON.parse(await request.text()); } catch (e) {}
        if (!prIn) return json({ error: "طلب غير صالح" }, 400);
        var prReq = prIn.token && !request.headers.get("Authorization")
          ? new Request(request.url, { headers: { "Authorization": "Bearer " + String(prIn.token) } }) : request;
        var prU = await getSessionUser(env, prReq);
        if (!prU) return json({ error: "غير مسجّل دخول" }, 401);
        var prVisit = String(prIn.visit || ""), prTool = String(prIn.tool || "");
        if (!/^[a-f0-9]{16,40}$/.test(prVisit) || PRESENCE_TOOLS.indexOf(prTool) < 0) return json({ error: "طلب غير صالح" }, 400);
        if (prIn.end) {
          // ago: seconds since the tab was hidden (it is closed two minutes later), so that time does not count
          var prAgo = Math.max(0, Math.min(3600, Math.round(+prIn.ago || 0)));
          await env.DB.prepare("UPDATE presence SET ended=1, last_seen=MAX(last_seen, datetime('now', ?3)) WHERE visit=?1 AND email=?2")
            .bind(prVisit, prU.email, "-" + prAgo + " seconds").run();
        } else {
          await env.DB.prepare(
            "INSERT INTO presence (visit, email, tool, started_at, last_seen) VALUES (?1, ?2, ?3, datetime('now'), datetime('now')) " +
            "ON CONFLICT(visit) DO UPDATE SET last_seen=datetime('now'), ended=0 WHERE presence.email=excluded.email").bind(prVisit, prU.email, prTool).run();
        }
        return json({ ok: true });
      }

      /* ---- 4ج) لوحة التحكم (Owner و Comms Manager) ----
         ?range=day (من نص ليل اليوم بتوقيت سوريا) | week (آخر 7 أيام) | month (آخر 30 يوم).
         الوقت: كل زيارة فترة من بدايتها لآخر نبضة (والزيارة اللي لسا مفتوحة لحد النبضة الجاية،
         دقيقة بالأكتر)، والفترات المتداخلة أو المتلاصقة بتندمج قبل الجمع: تابين مفتوحين سوا، أو
         زيارات كتيرة ورا بعض، بينحسبو وقت واحد. الزيارات = عدد الفترات بعد الدمج. */
      if (request.method === "GET" && path === "/dashboard") {
        var dbU = await getSessionUser(env, request);
        if (!dbU) return json({ error: "غير مسجّل دخول" }, 401);
        if (!isGlobalRole(dbU.role)) return json({ error: "غير مصرّح" }, 403);
        var dbRange = url.searchParams.get("range");
        var dbSyria = new Date(Date.now() + 3 * 3600000);   // Syria is UTC+3 all year
        var dbDay = new Date(Date.UTC(dbSyria.getUTCFullYear(), dbSyria.getUTCMonth(), dbSyria.getUTCDate()) - 3 * 3600000);
        var dbSince = dbRange === "month" ? new Date(Date.now() - 30 * 86400000) : dbRange === "week" ? new Date(Date.now() - 7 * 86400000) : dbDay;
        function sqlTime(d) { return d.toISOString().replace("T", " ").slice(0, 19); }
        var dbS = sqlTime(dbSince), dbD = sqlTime(dbDay);
        await env.DB.prepare("DELETE FROM presence WHERE last_seen < datetime('now','-90 days')").run();   // three months are kept
        var dbUsers = await env.DB.prepare("SELECT email, role, photo FROM users ORDER BY email").all();
        // where each one is: a visit still beating first (leaving one page for another
        // ends the old visit in the same second the new one starts), else the latest
        var dbNow = await env.DB.prepare(
          "SELECT email, tool, last_seen, ended FROM (SELECT email, tool, last_seen, ended, ROW_NUMBER() OVER (PARTITION BY email " +
          "ORDER BY (ended = 0 AND last_seen > datetime('now','-150 seconds')) DESC, last_seen DESC) AS rn FROM presence) WHERE rn = 1").all();
        var dbFrom = dbSince < dbDay ? dbS : dbD;
        var dbRows = (await env.DB.prepare("SELECT email, tool, started_at, last_seen, ended FROM presence WHERE last_seen > ?1").bind(dbFrom).all()).results || [];
        var nowMs = Date.now();
        function ms(s) { return Date.parse(String(s).replace(" ", "T") + "Z"); }
        function span(r, from) {   // [start, end] in ms, cut to the period
          var a = Math.max(ms(r.started_at), from), b = r.ended ? ms(r.last_seen) : Math.min(ms(r.last_seen) + 60000, nowMs);
          return b > a ? [a, b] : null;
        }
        /* The spans merged where they overlap or touch (within a minute): their total seconds and how many stretches remain. */
        function merged(list) {
          list.sort(function (x, y) { return x[0] - y[0]; });
          var secs = 0, n = 0, cur = null;
          list.forEach(function (s) {
            if (cur && s[0] <= cur[1] + 60000) { cur[1] = Math.max(cur[1], s[1]); return; }
            if (cur) { secs += cur[1] - cur[0]; n++; }
            cur = [s[0], s[1]];
          });
          if (cur) { secs += cur[1] - cur[0]; n++; }
          return { secs: Math.round(secs / 1000), n: n };
        }
        function group(rows, from, keyOf) {
          var g = {};
          rows.forEach(function (r) { var s = span(r, from); if (!s) return; var k = keyOf(r); (g[k] = g[k] || []).push(s); });
          return g;
        }
        var dayMs = dbDay.getTime(), sinceMs = dbSince.getTime();
        var todayRows = dbRows.filter(function (r) { return ms(r.last_seen) > dayMs; });
        var dbToday = [], tFirst = {}, tLast = {};
        todayRows.forEach(function (r) {
          if (!tFirst[r.email] || r.started_at < tFirst[r.email]) tFirst[r.email] = r.started_at;
          if (!tLast[r.email] || r.last_seen > tLast[r.email]) tLast[r.email] = r.last_seen;
        });
        var tG = group(todayRows, dayMs, function (r) { return r.email; });
        Object.keys(tFirst).forEach(function (e) { dbToday.push({ email: e, first_in: tFirst[e], last_seen: tLast[e], secs: tG[e] ? merged(tG[e]).secs : 0 }); });
        var rangeRows = dbRows.filter(function (r) { return ms(r.last_seen) > sinceMs; });
        var uG = group(rangeRows, sinceMs, function (r) { return r.email + "\n" + r.tool; }), dbUse = [];
        Object.keys(uG).forEach(function (k) { var m = merged(uG[k]), p = k.split("\n"); dbUse.push({ email: p[0], tool: p[1], visits: m.n, secs: m.secs }); });
        var aG = group(rangeRows, sinceMs, function (r) { return r.email; }), dbTotal = [];   // per user, across tools: two tabs at once count once
        Object.keys(aG).forEach(function (e) { dbTotal.push({ email: e, secs: merged(aG[e]).secs }); });
        var dbAi = await env.DB.prepare("SELECT email, kind, COUNT(*) AS n FROM ai_usage WHERE at > ?1 GROUP BY email, kind").bind(dbS).all();
        return json({ ok: true, now: sqlTime(new Date()), since: dbS,
          users: dbUsers.results || [], live: dbNow.results || [], today: dbToday, use: dbUse, total: dbTotal, ai: dbAi.results || [] });
      }

      /* ---- 5) قائمة المستخدمين (مفلترة حسب الدور + المشروع) ---- */
      if (request.method === "GET" && path === "/users") {
        var actor = await getSessionUser(env, request);
        if (!actor) return json({ error: "غير مسجّل دخول" }, 401);
        if (!canManage(actor.role)) return json({ error: "لا صلاحية" }, 403);
        var vis = rolesVisibleTo(actor.role);
        if (vis.length === 0) return json({ ok: true, users: [] });
        var placeholders = vis.map(function (_, i) { return "?" + (i + 1); }).join(",");
        var sql = "SELECT email, role, created_at, project_id FROM users WHERE role IN (" + placeholders + ") ORDER BY created_at";
        var rows = await env.DB.prepare(sql).bind(...vis).all();
        var usersOut = [];
        for (var ui = 0; ui < (rows.results || []).length; ui++) {
          var uu = rows.results[ui];
          var uprojs = await getUserProjectsBrief(env, uu.email, uu.role);
          usersOut.push({ email: uu.email, role: uu.role, created_at: uu.created_at, projects: uprojs });
        }
        return json({ ok: true, users: usersOut });
      }

      /* ---- 6) إضافة مستخدم ---- */
      if (request.method === "POST" && path === "/users/add") {
        var actor2 = await getSessionUser(env, request);
        if (!actor2) return json({ error: "غير مسجّل دخول" }, 401);
        if (!canManage(actor2.role)) return json({ error: "لا صلاحية" }, 403);
        var nb = await request.json();
        var nemail = (nb.email || "").trim().toLowerCase();
        var nrole = nb.role || "user";
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nemail)) return json({ error: "إيميل غير صالح" }, 400);
        if ((nb.password || "").length < 4) return json({ error: "كلمة السر 4 أحرف على الأقل" }, 400);
        if (!canAssign(actor2.role, nrole)) return json({ error: "لا يمكنك تعيين هذا الدور" }, 403);

        // مشاريع المستخدم الجديد (قائمة)
        var pids = Array.isArray(nb.project_ids) ? nb.project_ids.slice()
                 : (nb.project_id !== null && nb.project_id !== undefined ? [nb.project_id] : []);
        pids = pids.map(function (x) { return parseInt(x, 10); }).filter(function (x) { return !isNaN(x); });
        if (nrole === "comms") {
          pids = []; // comms عالمي بلا مشاريع محدّدة
        } else {
          if (pids.length === 0) return json({ error: "يجب اختيار مشروع واحد على الأقل" }, 400);
          for (var pi = 0; pi < pids.length; pi++) {
            var chk = await env.DB.prepare("SELECT id FROM projects WHERE id=?1").bind(pids[pi]).first();
            if (!chk) return json({ error: "مشروع غير موجود (" + pids[pi] + ")" }, 404);
          }
          // admin يمنح فقط من ضمن مشاريعه
          if (!isGlobalRole(actor2.role)) {
            var mine = await getUserProjectIds(env, actor2.email);
            for (var pj = 0; pj < pids.length; pj++) {
              if (mine.indexOf(pids[pj]) < 0) return json({ error: "لا صلاحية على أحد المشاريع المحدّدة" }, 403);
            }
          }
        }

        var dup = await env.DB.prepare("SELECT email FROM users WHERE email=?1").bind(nemail).first();
        if (dup) return json({ error: "هذا الإيميل موجود مسبقاً" }, 409);
        var nph = await hashPassword(nb.password);
        var firstPid = pids.length ? pids[0] : null;
        await env.DB.prepare("INSERT INTO users (email,password,role,project_id) VALUES (?1,?2,?3,?4)")
          .bind(nemail, nph, nrole, firstPid).run();
        for (var pk = 0; pk < pids.length; pk++) {
          await env.DB.prepare("INSERT OR IGNORE INTO user_projects (email,project_id) VALUES (?1,?2)").bind(nemail, pids[pk]).run();
        }
        return json({ ok: true });
      }

      /* ---- 7) حذف مستخدم ---- */
      if (request.method === "POST" && path === "/users/delete") {
        var actor3 = await getSessionUser(env, request);
        if (!actor3) return json({ error: "غير مسجّل دخول" }, 401);
        if (!canManage(actor3.role)) return json({ error: "لا صلاحية" }, 403);
        var db = await request.json();
        var temail = (db.email || "").trim().toLowerCase();
        var target = await env.DB.prepare("SELECT email,role,project_id FROM users WHERE email=?1").bind(temail).first();
        if (!target) return json({ error: "المستخدم غير موجود" }, 404);
        if (target.role === "owner") return json({ error: "لا يمكن حذف الـ Owner" }, 403);
        if (target.email === actor3.email) return json({ error: "لا يمكنك حذف حسابك" }, 403);
        if (!canTarget(actor3.role, target.role)) return json({ error: "لا صلاحية على هذا الدور" }, 403);
        await env.DB.prepare("DELETE FROM users WHERE email=?1").bind(temail).run();
        await env.DB.prepare("DELETE FROM sessions WHERE email=?1").bind(temail).run();
        await env.DB.prepare("DELETE FROM user_projects WHERE email=?1").bind(temail).run();
        return json({ ok: true });
      }

      /* ---- 7ب) تعديل مشاريع مستخدم (صلاحيات) ---- */
      if (request.method === "POST" && path === "/users/set-projects") {
        var spActor = await getSessionUser(env, request);
        if (!spActor) return json({ error: "غير مسجّل دخول" }, 401);
        if (!canManage(spActor.role)) return json({ error: "لا صلاحية" }, 403);
        var spb = await request.json();
        var spEmail = (spb.email || "").trim().toLowerCase();
        var spPids = Array.isArray(spb.project_ids) ? spb.project_ids.map(function (x) { return parseInt(x, 10); }).filter(function (x) { return !isNaN(x); }) : [];
        var spTarget = await env.DB.prepare("SELECT email,role FROM users WHERE email=?1").bind(spEmail).first();
        if (!spTarget) return json({ error: "المستخدم غير موجود" }, 404);
        if (spTarget.role === "owner" || spTarget.role === "comms") return json({ error: "هذا الدور وصوله شامل ولا يُخصّص" }, 400);
        if (!canTarget(spActor.role, spTarget.role)) return json({ error: "لا صلاحية على هذا الدور" }, 403);
        if (spPids.length === 0) return json({ error: "يجب اختيار مشروع واحد على الأقل" }, 400);
        for (var si = 0; si < spPids.length; si++) {
          var spChk = await env.DB.prepare("SELECT id FROM projects WHERE id=?1").bind(spPids[si]).first();
          if (!spChk) return json({ error: "مشروع غير موجود (" + spPids[si] + ")" }, 404);
        }
        if (!isGlobalRole(spActor.role)) {
          var spMine = await getUserProjectIds(env, spActor.email);
          for (var sj = 0; sj < spPids.length; sj++) if (spMine.indexOf(spPids[sj]) < 0) return json({ error: "لا صلاحية على أحد المشاريع" }, 403);
        }
        var spOld = await getUserProjectIds(env, spEmail);
        await env.DB.prepare("DELETE FROM user_projects WHERE email=?1").bind(spEmail).run();
        for (var sk = 0; sk < spPids.length; sk++) await env.DB.prepare("INSERT OR IGNORE INTO user_projects (email,project_id) VALUES (?1,?2)").bind(spEmail, spPids[sk]).run();
        // a tool taken away: a «revoked» line, so its owner is told once («تم إيقاف أداة … لديك»)
        for (var sr = 0; sr < spOld.length; sr++) if (spPids.indexOf(spOld[sr]) < 0)
          await env.DB.prepare("INSERT INTO access_requests (email, project_id, status, decided_by, decided_at) VALUES (?1, ?2, 'revoked', ?3, datetime('now'))").bind(spEmail, spOld[sr], spActor.email).run();
        // a tool given: an «approved» line («انفتحتلك أداة …»); a waiting request for it is the one approved
        for (var sg = 0; sg < spPids.length; sg++) if (spOld.indexOf(spPids[sg]) < 0) {
          var sgOpen = await env.DB.prepare("SELECT id FROM access_requests WHERE email=?1 AND project_id=?2 AND status='pending' ORDER BY id DESC LIMIT 1").bind(spEmail, spPids[sg]).first();
          if (sgOpen) await env.DB.prepare("UPDATE access_requests SET status='approved', decided_by=?1, decided_at=datetime('now') WHERE id=?2").bind(spActor.email, sgOpen.id).run();
          else await env.DB.prepare("INSERT INTO access_requests (email, project_id, status, decided_by, decided_at) VALUES (?1, ?2, 'approved', ?3, datetime('now'))").bind(spEmail, spPids[sg], spActor.email).run();
        }
        await env.DB.prepare("UPDATE users SET project_id=?1 WHERE email=?2").bind(spPids[0], spEmail).run();
        return json({ ok: true });
      }

      /* ---- 7ج) طلبات الصلاحيات ----
         المستخدم يطلب أداة أو أكثر من الأدوات المقفولة عنده (السبب اختياري)، والـ Owner أو
         الـ Comms Manager يقرّر بكل أداة لحالها؛ الموافقة تضيف المشروع لحسابه مباشرة.
         جدول access_requests: سطر لكل أداة، status = pending | approved | rejected | revoked
         (revoked: أداة انشالت من الحساب بـ «إدارة المستخدمين»، وأداة انضافت هونيك بتنكتب approved)، و seen = 1 بعد ما يشوف صاحب الطلب القرار. */
      if (path.indexOf("/access/") === 0) {
        var acU = await getSessionUser(env, request);
        if (!acU) return json({ error: "غير مسجّل دخول" }, 401);

        // طلبات المستخدم نفسه: آخر طلب لكل أداة (للقفل و«قيد المراجعة» والقرار الجديد)
        if (request.method === "GET" && path === "/access/mine") {
          var amRows = await env.DB.prepare(
            "SELECT r.id, r.status, r.note, r.seen, r.created_at, r.decided_at, p.slug, p.name FROM access_requests r JOIN projects p ON p.id=r.project_id " +
            "WHERE r.email=?1 AND r.id IN (SELECT MAX(id) FROM access_requests WHERE email=?1 GROUP BY project_id)").bind(acU.email).all();
          return json({ ok: true, requests: amRows.results || [] });
        }

        // كل طلبات المستخدم وقراراتها، لصفحته «سجل الصلاحيات» — بلا اسم مين قرّر
        if (request.method === "GET" && path === "/access/history") {
          var ahRows = await env.DB.prepare(
            "SELECT r.id, r.status, r.reason, r.note, r.seen, r.created_at, r.decided_at, p.slug, p.name FROM access_requests r JOIN projects p ON p.id=r.project_id " +
            "WHERE r.email=?1 ORDER BY r.id DESC LIMIT 100").bind(acU.email).all();
          return json({ ok: true, requests: ahRows.results || [] });
        }

        if (request.method === "POST" && path === "/access/request") {
          if (isGlobalRole(acU.role)) return json({ error: "حسابك بيوصل لكل الأدوات" }, 400);
          var arIn = await request.json().catch(function () { return null; });
          var arSlugs = (arIn && Array.isArray(arIn.slugs) ? arIn.slugs : []).map(function (x) { return String(x); }).slice(0, ACCESS_MAX_PER_REQUEST);
          var arReason = String(arIn && arIn.reason || "").trim().slice(0, 500) || null;
          if (!arSlugs.length) return json({ error: "اختر أداة وحدة على الأقل" }, 400);
          var arToday = await env.DB.prepare("SELECT COUNT(*) AS c FROM access_requests WHERE email=?1 AND created_at>datetime('now','-1 day')").bind(acU.email).first();
          if (((arToday && arToday.c) || 0) + arSlugs.length > ACCESS_DAILY_MAX) return json({ error: "وصلت للحد اليومي لطلبات الصلاحيات. جرّب بكرا." }, 429);
          var arMine = await getUserProjectIds(env, acU.email), arAdded = [];
          for (var ai = 0; ai < arSlugs.length; ai++) {
            var arP = await env.DB.prepare("SELECT id, name FROM projects WHERE slug=?1 AND status='ready'").bind(arSlugs[ai]).first();
            if (!arP) return json({ error: "أداة غير موجودة" }, 404);
            if (arMine.indexOf(arP.id) >= 0) continue;   // already has it
            var arLast = await env.DB.prepare("SELECT status, decided_at FROM access_requests WHERE email=?1 AND project_id=?2 ORDER BY id DESC LIMIT 1").bind(acU.email, arP.id).first();
            if (arLast && arLast.status === "pending") continue;   // one open request per tool
            if (arLast && arLast.status === "rejected" && arLast.decided_at > new Date(Date.now() - ACCESS_RETRY_DAYS * 86400000).toISOString().replace("T", " ").slice(0, 19))
              return json({ error: "طلب " + arP.name + " انرفض مؤخراً، فيك تطلبه مرة تانية بعد " + ACCESS_RETRY_DAYS + " أيام من الرفض" }, 409);
            await env.DB.prepare("INSERT INTO access_requests (email, project_id, reason) VALUES (?1, ?2, ?3)").bind(acU.email, arP.id, arReason).run();
            arAdded.push(arP.name);
          }
          return json({ ok: true, added: arAdded });
        }

        // صاحب الطلب شاف القرار: ما عاد يطلعلو
        if (request.method === "POST" && path === "/access/seen") {
          var asIn = await request.json().catch(function () { return null; });
          var asIds = (asIn && Array.isArray(asIn.ids) ? asIn.ids : []).map(function (x) { return parseInt(x, 10); }).filter(function (x) { return !isNaN(x); }).slice(0, 50);
          for (var sx = 0; sx < asIds.length; sx++) await env.DB.prepare("UPDATE access_requests SET seen=1 WHERE id=?1 AND email=?2 AND status<>'pending'").bind(asIds[sx], acU.email).run();
          return json({ ok: true });
        }

        // من هون: للـ Owner والـ Comms Manager بس
        if (!isGlobalRole(acU.role)) return json({ error: "لا صلاحية" }, 403);

        if (request.method === "GET" && path === "/access/requests") {
          var alRows = await env.DB.prepare(
            "SELECT r.id, r.email, r.reason, r.status, r.note, r.decided_by, r.created_at, r.decided_at, p.slug, p.name FROM access_requests r JOIN projects p ON p.id=r.project_id " +
            "WHERE r.status='pending' OR r.decided_at>datetime('now','-30 days') ORDER BY (r.status='pending') DESC, r.id DESC LIMIT 200").all();
          return json({ ok: true, requests: alRows.results || [] });
        }

        if (request.method === "POST" && path === "/access/decide") {
          var adIn = await request.json().catch(function () { return null; });
          var adId = parseInt(adIn && adIn.id, 10), adOk = !!(adIn && adIn.approve), adNote = String(adIn && adIn.note || "").trim().slice(0, 300) || null;
          var adR = await env.DB.prepare("SELECT id, email, project_id, status FROM access_requests WHERE id=?1").bind(adId).first();
          if (!adR) return json({ error: "الطلب غير موجود" }, 404);
          if (adR.status !== "pending") return json({ error: "انقرّر بهالطلب من قبل" }, 409);
          var adUser = await env.DB.prepare("SELECT email, role FROM users WHERE email=?1").bind(adR.email).first();
          if (!adUser) return json({ error: "صاحب الطلب ما عاد موجود" }, 404);
          if (adOk) {
            await env.DB.prepare("INSERT OR IGNORE INTO user_projects (email, project_id) VALUES (?1, ?2)").bind(adR.email, adR.project_id).run();
            await env.DB.prepare("UPDATE users SET project_id=?1 WHERE email=?2 AND project_id IS NULL").bind(adR.project_id, adR.email).run();
          }
          await env.DB.prepare("UPDATE access_requests SET status=?1, note=?2, decided_by=?3, decided_at=datetime('now') WHERE id=?4")
            .bind(adOk ? "approved" : "rejected", adNote, acU.email, adId).run();
          return json({ ok: true });
        }
        return json({ error: "غير موجود" }, 404);
      }

      /* ---- 7b) تعيين كلمة سر لمستخدم ---- */
      if (request.method === "POST" && path === "/users/set-password") {
        var pwActor = await getSessionUser(env, request);
        if (!pwActor) return json({ error: "غير مسجّل دخول" }, 401);
        if (!canManage(pwActor.role)) return json({ error: "لا صلاحية" }, 403);
        var pwb = await request.json();
        var pwEmail = (pwb.email || "").trim().toLowerCase();
        var pwPass = (pwb.password || "") + "";
        var pwTarget = await env.DB.prepare("SELECT email,role FROM users WHERE email=?1").bind(pwEmail).first();
        if (!pwTarget) return json({ error: "المستخدم غير موجود" }, 404);
        if (!canTarget(pwActor.role, pwTarget.role)) return json({ error: "لا صلاحية على هذا الدور" }, 403);
        if (pwPass.length < 4) return json({ error: "كلمة السر 4 أحرف على الأقل" }, 400);
        var pwHash = await hashPassword(pwPass);
        await env.DB.prepare("UPDATE users SET password=?1 WHERE email=?2").bind(pwHash, pwEmail).run();
        return json({ ok: true });
      }

      /* ---- 7b2) Reels Gen: موسيقى خلفية عبر ElevenLabs Music ----
         المفتاح سرّ بالـ Worker (ELEVENLABS_API_KEY) ولا يصل للمتصفح. مرحلة التجربة:
         owner و comms فقط، وحد يومي لكل مستخدم (جدول ai_usage). يعيد ملف mp3. */
      if (request.method === "POST" && path === "/reels/music") {
        var muUser = await getSessionUser(env, request);
        if (!muUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!isGlobalRole(muUser.role)) return json({ error: "لا صلاحية" }, 403);
        if (!env.ELEVENLABS_API_KEY) return json({ error: "مفتاح ElevenLabs غير مضبوط" }, 500);
        var mub = await request.json();
        var muPrompt = String(mub.prompt || "").trim().slice(0, MUSIC_PROMPT_MAX);
        var muSecs = Math.round(Number(mub.seconds) || 0);
        if (!muPrompt) return json({ error: "اكتب وصف الموسيقى" }, 400);
        if (muSecs < MUSIC_MIN_SEC || muSecs > MUSIC_MAX_SEC) return json({ error: "المدة بين " + MUSIC_MIN_SEC + " و" + MUSIC_MAX_SEC + " ثانية" }, 400);
        var muSince = new Date(Date.now() - 86400000).toISOString().replace("T", " ").slice(0, 19);
        var muUsed = await env.DB.prepare("SELECT COUNT(*) AS c FROM ai_usage WHERE email=?1 AND kind='music' AND at>?2").bind(muUser.email, muSince).first();
        if (muUsed && muUsed.c >= MUSIC_DAILY_MAX) return json({ error: "وصلت للحد اليومي (" + MUSIC_DAILY_MAX + " مقطوعة). جرّب بكرا." }, 429);
        var muRes = await fetch("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128", {
          method: "POST",
          headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: muPrompt, music_length_ms: muSecs * 1000, force_instrumental: mub.instrumental !== false })
        });
        if (!muRes.ok) {
          var muErr = ""; try { var mue = await muRes.json(); muErr = (mue.detail && (mue.detail.message || mue.detail)) || ""; } catch (e) {}
          return json({ error: "تعذّر توليد الموسيقى" + (muErr ? ": " + (typeof muErr === "string" ? muErr : JSON.stringify(muErr)) : "") }, 502);
        }
        await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'music', datetime('now'))").bind(muUser.email).run();
        return new Response(muRes.body, { status: 200, headers: { ...cors(), "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
      }

      /* ---- 7b3) Reels Gen: سكريبت المستخدم ← جمل التعليق الصوتي + نصوص الكروت (Gemini) ----
         لكل من يملك أداة reels-gen. يعيد {lines:[{voice, card}]}: كل جملة تُقرأ بالتعليق،
         و card نص قصير لكرت يظهر معها (فارغ لمعظم الجمل). */
      if (request.method === "POST" && path === "/reels/script") {
        var scUser = await getSessionUser(env, request);
        if (!scUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, scUser, "reels-gen"))) return json({ error: "لا صلاحية" }, 403);
        if (!reelsKey(env)) return json({ error: "مفتاح Gemini غير مضبوط" }, 500);
        var scb = await request.json();
        var scText = String(scb.script || "").trim().slice(0, SCRIPT_MAX_CHARS);
        var scSecs = Math.max(15, Math.min(80, Math.round(Number(scb.seconds) || 40)));
        if (!scText) return json({ error: "اكتب السكريبت أولاً" }, 400);
        if ((await usedToday(env, scUser.email, "script")) >= SCRIPT_DAILY_MAX) return json({ error: "وصلت للحد اليومي للصياغة. جرّب بكرا." }, 429);
        var scWords = Math.round(scSecs * 2.1);
        var scSys =
"You write the voiceover and on-screen text cards for a short vertical social-media reel (Instagram/Facebook) for an NGO's education and community projects in Syria.\n" +
"The user gives a rough script or notes. Rewrite it into a voiceover read by a male narrator, plus a few short text cards.\n" +
"LANGUAGE: simple, warm Syrian colloquial Arabic — a neutral 'white' Syrian dialect that any Syrian understands. NOT heavy Modern Standard Arabic, and NOT the marked accent of any one city or region (avoid strongly Aleppine, Damascene, coastal or rural markers). Natural spoken phrasing, e.g. «شو»، «هيك»، «كتير»، «لأنو»، «عم».\n" +
"LENGTH: the whole voiceover must be read in about " + scSecs + " seconds — about " + Math.round(scWords * 0.9) + " to " + scWords + " words in total. Never exceed " + scWords + " words.\n" +
"LINES: split the voiceover into 7 to 12 short sentences (one breath each, 4–14 words). The last line is a short closing/call-to-action.\n" +
"CARDS: a card is on-screen text shown ALONE, in silence, just BEFORE its line is spoken — the narrator NEVER reads it. Give a card on the FIRST line (the hook: a question or striking statement that makes people stop scrolling) and on each line where the reel moves to a NEW idea — 3 cards in total (4 at most); every other line has card \"\". A card is at most 7 words, in the same dialect, punchy, and may be split over two lines with \\n at a natural break (like «شو نفع الشهادة\\nاذا ما عم تعرف تستخدمها؟»).\n" +
"NO REPETITION: the voice line after a card must NOT repeat, paraphrase or re-ask the card — the viewer has just read it. The line picks up from the card and moves the thought forward (answers the question, gives the example, adds the next fact).\n" +
"Keep names of people, places, projects and organisations exactly as given. Use Western digits 0-9. No emojis, no hashtags, no stage directions.\n" +
"Return ONLY JSON: {\"lines\":[{\"voice\":\"...\",\"card\":\"...\"}]}";
        // Gemini answers 503/429 ("high demand") at busy times: retry, then fall back to the lighter model
        var scBody = JSON.stringify({
          system_instruction: { parts: [{ text: scSys }] },
          contents: [{ role: "user", parts: [{ text: scText }] }],
          generationConfig: { temperature: 0.7, responseMimeType: "application/json" }
        });
        var scTries = ["gemini-flash-latest", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-flash-lite-latest"];
        var scR = null, scD = null;
        for (var sci = 0; sci < scTries.length; sci++) {
          if (sci) await new Promise(function (r) { setTimeout(r, 800 * sci); });
          try {
            scR = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + scTries[sci] + ":generateContent?key=" + reelsKey(env),
              { method: "POST", headers: { "Content-Type": "application/json" }, body: scBody });
            scD = await scR.json();
          } catch (e) { scR = null; scD = null; continue; }
          if (scR.ok || (scR.status !== 503 && scR.status !== 429 && scR.status !== 500)) break;
        }
        if (!scR) return json({ error: "تعذّر الاتصال بخدمة الصياغة" }, 502);
        if (!scR.ok) {
          var scBusy = scR.status === 503 || scR.status === 429;
          return json({ error: scBusy ? "خدمة الصياغة (Gemini) مضغوطة حالياً — جرّب بعد دقيقة" : ((scD && scD.error && scD.error.message) || "فشلت الصياغة") }, 502);
        }
        var scOut = ""; try { scOut = scD.candidates[0].content.parts[0].text || ""; } catch (e) {}
        var scParsed; try { scParsed = JSON.parse(scOut); } catch (e) { return json({ error: "ردّ الصياغة غير صالح" }, 502); }
        var scLines = (Array.isArray(scParsed && scParsed.lines) ? scParsed.lines : [])
          .map(function (l) { return { voice: String(l && l.voice || "").trim(), card: String(l && l.card || "").trim() }; })
          .filter(function (l) { return l.voice; }).slice(0, 14);
        if (!scLines.length) return json({ error: "لم تُرجع الصياغة أي جملة" }, 502);
        await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'script', datetime('now'))").bind(scUser.email).run();
        return json({ ok: true, lines: scLines });
      }

      /* ---- 7b4) Reels Gen: تعليق صوتي بصوت مازن لاوند (ElevenLabs، مع توقيت كل جملة) ----
         يستقبل {lines:[نص]} ويقرؤها دفعة واحدة (أداء متصل)، ثم يحسب من محاذاة الأحرف
         بداية ونهاية كل جملة. يعيد {audio: mp3 base64, lines:[{start,end}], duration}. */
      if (request.method === "POST" && path === "/reels/voice") {
        var vcUser = await getSessionUser(env, request);
        if (!vcUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, vcUser, "reels-gen"))) return json({ error: "لا صلاحية" }, 403);
        if (!env.ELEVENLABS_API_KEY) return json({ error: "مفتاح ElevenLabs غير مضبوط" }, 500);
        var vcb = await request.json();
        var vcLines = (Array.isArray(vcb.lines) ? vcb.lines : []).map(function (l) { return String(l || "").replace(/\s+/g, " ").trim(); }).filter(Boolean);
        if (!vcLines.length) return json({ error: "لا يوجد نص للتعليق" }, 400);
        var vcText = vcLines.join("\n");
        if (vcText.length > VOICE_MAX_CHARS) return json({ error: "نص التعليق طويل (" + vcText.length + " حرف، الحد " + VOICE_MAX_CHARS + ")" }, 400);
        if ((await usedToday(env, vcUser.email, "voice")) >= VOICE_DAILY_MAX) return json({ error: "وصلت للحد اليومي (" + VOICE_DAILY_MAX + " تعليق). جرّب بكرا." }, 429);
        var vcId = await findVoiceId(env);
        if (!vcId) return json({ error: "لم أجد صوت «Mazen Lawand» في حساب ElevenLabs ولا في مكتبة الأصوات" }, 502);
        var vcR = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + encodeURIComponent(vcId) + "/with-timestamps?output_format=mp3_44100_128", {
          method: "POST",
          headers: { "xi-api-key": env.ELEVENLABS_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({ text: vcText, model_id: VOICE_MODEL,
                                 voice_settings: { stability: 0.5, similarity_boost: 0.8, style: 0.15, use_speaker_boost: true } })
        });
        if (!vcR.ok) {
          var vcErr = ""; try { var vce = await vcR.json(); vcErr = (vce.detail && (vce.detail.message || vce.detail)) || ""; } catch (e) {}
          if (vcR.status === 404 || vcR.status === 400) voiceIdCache = null;   // صوت محذوف/مُستبدل: ابحث من جديد بالمرة الجاية
          return json({ error: "تعذّر توليد التعليق" + (vcErr ? ": " + (typeof vcErr === "string" ? vcErr : JSON.stringify(vcErr)) : "") }, 502);
        }
        var vcD = await vcR.json(), al = vcD.alignment || vcD.normalized_alignment || {};
        var chars = al.characters || [], cs = al.character_start_times_seconds || [], ce = al.character_end_times_seconds || [];
        // حدود كل جملة بمواقع أحرفها داخل النص المجمّع (الجمل مفصولة بسطر جديد)
        var vcTimes = [], off = 0;
        vcLines.forEach(function (l) {
          var a = off, b = off + l.length - 1, s = null, e = null;
          for (var i = a; i <= b && i < chars.length; i++) { if (!/\s/.test(chars[i])) { if (s === null) s = cs[i]; e = ce[i]; } }
          vcTimes.push({ start: s === null ? 0 : s, end: e === null ? 0 : e });
          off += l.length + 1;
        });
        await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'voice', datetime('now'))").bind(vcUser.email).run();
        return json({ ok: true, audio: vcD.audio_base64, lines: vcTimes, duration: ce.length ? ce[ce.length - 1] : 0 });
      }

      /* ---- 7b5) Reels Gen: تلخيص فيديو بالكلام — أفكار كاملة (Gemini، خطوتان) ----
         الجسم: [4 بايت طول JSON][JSON {seconds, segments:[[start,end]], transcript?, avoid?, goals?}][صوت Ogg Opus].
         avoid: سلاسل [from,to] استعملتها ريلات تانية من نفس الفيديو — ما بتنعرض على Gemini
         وما بترجع؛ goals: أهداف تلك الريلات، ليختار هدفاً غيرها إن سمح المحتوى.
         المقاطع حدودها سكتات اكتشفها المتصفح. الخطوة 1: Gemini يسمع الصوت ويفرّغ كل مقطع
         برقمه فقط (يُرفع عبر Files API ويُحذف بعدها مباشرة) — وتُتخطّى إن أرسل المتصفح
         التفريغ من مرة سابقة (بلا صوت). الخطوة 2: نص فقط — يحدّد هدف الريل من قائمة ثابتة
         ويختار سلاسل متتالية (from..to) كل منها فكرة كاملة، مرتّبة حسب بنية الهدف.
         الرد يتدفّق (slowJSON): {goal, topic, transcript, moments:[{from,to,why}]} أو {error}. */
      if (request.method === "POST" && path === "/reels/moments") {
        var moUser = await getSessionUser(env, request);
        if (!moUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, moUser, "reels-gen"))) return json({ error: "لا صلاحية" }, 403);
        var moKey = reelsKey(env);
        if (!moKey) return json({ error: "مفتاح Gemini غير مضبوط" }, 500);
        if (Number(request.headers.get("Content-Length") || 0) > MOMENTS_MAX_BYTES) return json({ error: "صوت الفيديو أكبر من المسموح" }, 413);
        if ((await usedToday(env, moUser.email, "moments")) >= MOMENTS_DAILY_MAX) return json({ error: "وصلت للحد اليومي لتحليل الكلام. جرّب بكرا." }, 429);
        var moIn = splitAudioBody(await request.arrayBuffer());
        if (!moIn) return json({ error: "طلب غير صالح" }, 400);
        var moSegs = momentsSegs(moIn.meta), moRoom = Math.max(8, Math.min(90, Number(moIn.meta.seconds) || 40));
        var moKnown = Array.isArray(moIn.meta.transcript) && moIn.meta.transcript.length === moSegs.length;
        if (!moSegs.length || (!moKnown && moIn.audio.byteLength < 100)) return json({ error: "ما في كلام بالفيديو" }, 400);
        var moModels = ["gemini-flash-latest", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-flash-lite-latest"];
        return slowJSON(async function () {
          var moText = moSegs.map(function (s, i) { return moKnown ? String(moIn.meta.transcript[i] || "").slice(0, 400) : ""; });
          if (!moKnown) {
            // 1) transcribe each numbered segment from the audio — nothing else
            var moUp = await geminiUpload(moKey, moIn.audio, "audio/ogg", "reels-gen-moments");
            if (moUp.error) { geminiDelete(moKey, ctx, moUp.file); return { error: moUp.error }; }
            var moT;
            try {
              var moList = moSegs.map(function (s, i) { return (i + 1) + ": " + s[0].toFixed(1) + "-" + s[1].toFixed(1); }).join("\n");
              moT = await geminiJSON(moKey, moModels, {
                system_instruction: { parts: [{ text:
"You transcribe speech. You get a soundtrack and a numbered list of segments, each with its start and end in seconds from the start of the audio.\n" +
"For EVERY number in the list, in order, write exactly the words spoken inside that time span, as spoken: the speaker's own dialect (mostly Syrian Arabic, in Arabic script), and English or other words as they are said. No translation, no correction, no summary.\n" +
"The list marks where there is SOUND, not where there are words. If a segment has no clear words (music, applause, laughter, noise, tones, unclear voices), its text is \"\".\n" +
"NEVER invent or guess words. Write only what you actually hear.\n" +
"Return ONLY JSON: {\"segments\":[{\"n\":1,\"text\":\"...\"}, ...]}, one entry per number, covering all " + moSegs.length + " numbers." }] },
                contents: [{ role: "user", parts: [{ file_data: { mime_type: "audio/ogg", file_uri: moUp.file.uri } }, { text: "Segments (number: start-end seconds):\n" + moList }] }],
                generationConfig: { temperature: 0, maxOutputTokens: 65536, thinkingConfig: { thinkingBudget: 0 }, responseMimeType: "application/json", responseSchema: {
                  type: "OBJECT", required: ["segments"], properties: { segments: { type: "ARRAY", items: { type: "OBJECT", required: ["n", "text"],
                    properties: { n: { type: "INTEGER" }, text: { type: "STRING" } } } } } } }
              }, "transcribe");
            } finally { geminiDelete(moKey, ctx, moUp.file); }
            if (moT.error) return { error: moT.error };
            ((moT.data && moT.data.segments) || []).forEach(function (x) {
              var n = Math.round(Number(x && x.n)); if (n >= 1 && n <= moSegs.length) moText[n - 1] = String(x.text || "").replace(/\s+/g, " ").trim().slice(0, 400);
            });
          }
          await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'moments', datetime('now'))").bind(moUser.email).run();
          var moAvoid = {}, moFree = moText.slice();
          (Array.isArray(moIn.meta.avoid) ? moIn.meta.avoid : []).slice(0, 300).forEach(function (r) {
            for (var k = Math.max(1, Math.round(Number(r && r[0]))); k <= Math.min(moSegs.length, Math.round(Number(r && r[1]))); k++) { moAvoid[k] = true; moFree[k - 1] = null; }
          });
          var moUsedGoals = (Array.isArray(moIn.meta.goals) ? moIn.meta.goals : []).map(String).filter(function (g) { return MOMENTS_GOALS[g]; }).slice(0, 6);
          var moSaid = momentsLines(moSegs, moFree);
          if (!moSaid.length) return { ok: true, goal: "", topic: "", transcript: moText, moments: [] };

          // 2) from the text alone: the reel's goal, a plan, then whole thoughts in that goal's shape
          var moGoals = Object.keys(MOMENTS_GOALS), moLo = Math.max(5, moRoom - 6);
          var moAsk = [{ role: "user", parts: [{ text: "Transcript:\n" + moSaid.join("\n") }] }];
          var moSel = {
            system_instruction: { parts: [{ text:
"You are a video editor making a short vertical summary reel from a long video about an NGO's education and community projects in Syria.\n" +
"You get the video's transcript as numbered segments: number [start-end seconds, length] words. Segments are split at pauses, so one sentence often runs over several segments. Missing numbers had no words.\n" +
"1) 'goal': decide from the content what this reel is for, exactly one of: " + moGoals.map(function (g) { return "«" + g + "» (" + MOMENTS_GOALS[g] + ")"; }).join("; ") + ".\n" +
"2) 'topic': one short Arabic sentence, the video's main idea.\n" +
"3) 'plan': a few short lines. Walk through the goal's structure step by step and, for each step, name the segment numbers that say it best, with their seconds. Add up the seconds.\n" +
"4) 'moments': the RUNS of consecutive segments (from..to) from your plan, in the order the reel plays them, so that someone who sees only the reel understands the idea clearly, in the speakers' own voices.\n" +
momentsRules(moLo, moRoom) +
(Object.keys(moAvoid).length ? "- Other reels were already made from this video; their segments are left out of the transcript. Make this reel tell a DIFFERENT idea or angle" +
  (moUsedGoals.length ? ", with a goal other than " + moUsedGoals.map(function (g) { return "«" + g + "»"; }).join(" and ") + " unless the content fits no other" : "") + ".\n" : "") +
"Return ONLY JSON." }] },
            contents: moAsk,
            generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: {
              type: "OBJECT", required: ["goal", "topic", "plan", "moments"], propertyOrdering: ["goal", "topic", "plan", "moments"], properties: {
                goal: { type: "STRING", enum: moGoals }, topic: { type: "STRING" }, plan: { type: "STRING" }, moments: MOMENTS_RUNS_SCHEMA } } }
          };
          var moS = await geminiJSON(moKey, moModels, moSel, "select");
          if (moS.error) return { error: moS.error, transcript: moText };
          var moMoments = momentsRuns(moS.data.moments, moSegs, moFree), moSpoken = moFree.reduce(function (s, t, i) { return s + (t ? moSegs[i][1] - moSegs[i][0] : 0); }, 0);
          if (momentsSecs(moMoments, moSegs) < moLo - 4 && moSpoken > moRoom * 1.3) {   // far too short while there is enough to say: ask once more
            moAsk.push({ role: "model", parts: [{ text: JSON.stringify(moS.data) }] },
                       { role: "user", parts: [{ text: "Your runs last " + Math.round(momentsSecs(moMoments, moSegs)) + " seconds; the reel needs " + moLo + " to " + moRoom + ". Keep what works and add more complete, self-contained thoughts that fit the goal's structure." }] });
            var moS2 = await geminiJSON(moKey, moModels, moSel, "select-again");
            var moM2 = moS2.error ? [] : momentsRuns(moS2.data.moments, moSegs, moFree);
            if (momentsSecs(moM2, moSegs) > momentsSecs(moMoments, moSegs)) { moS = moS2; moMoments = moM2; }
          }
          var moGoal = String(moS.data.goal || ""); if (!MOMENTS_GOALS[moGoal]) moGoal = "";
          return { ok: true, goal: moGoal, topic: String(moS.data.topic || "").trim().slice(0, 200), transcript: moText, moments: moMoments };
        });
      }

      /* ---- 7b6) Reels Gen: ناقد يسمع الريل كمشاهد عادي، ومحرّر يعدّل حسب نقده ----
         الجسم كـ /reels/moments، والصوت هنا صوت الريل نفسه (اللحظات المختارة بالتتابع).
         JSON: {seconds, goal, topic, segments, transcript, moments:[{from,to,why}], starts:[ث],
         revise}. الناقد «أعمى»: يسمع الصوت فقط ويعرف أين يبدأ كل مقطع، لا أكثر — لا
         التفريغ ولا الهدف. يقول ما فهمه، ويقيّم ويحدّد المشاكل بأرقام اللحظات. إن كانت
         العلامة دون 8 وطُلب التعديل، يعدّل المحرّر (نص فقط) الاختيار على ضوء النقد.
         الرد يتدفّق: {critique:{understood, scores, issues, overall}, moments|null, plan} أو {error}. */
      if (request.method === "POST" && path === "/reels/critique") {
        var crUser = await getSessionUser(env, request);
        if (!crUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, crUser, "reels-gen"))) return json({ error: "لا صلاحية" }, 403);
        var crKey = reelsKey(env);
        if (!crKey) return json({ error: "مفتاح Gemini غير مضبوط" }, 500);
        if ((await usedToday(env, crUser.email, "critique")) >= CRITIQUE_DAILY_MAX) return json({ error: "وصلت للحد اليومي للنقد. جرّب بكرا." }, 429);
        var crIn = splitAudioBody(await request.arrayBuffer());
        if (!crIn) return json({ error: "طلب غير صالح" }, 400);
        var crM = crIn.meta, crSegs = momentsSegs(crM), crRoom = Math.max(8, Math.min(90, Number(crM.seconds) || 40)), crLo = Math.max(5, crRoom - 6);
        var crText = crSegs.map(function (s, i) { return String((crM.transcript || [])[i] || "").slice(0, 400); });
        var crRuns = momentsRuns(crM.moments, crSegs, crText), crStarts = (Array.isArray(crM.starts) ? crM.starts : []).map(Number);
        if (!crRuns.length || crStarts.length !== crRuns.length || crIn.audio.byteLength < 100) return json({ error: "طلب غير صالح" }, 400);
        var crModels = ["gemini-flash-latest", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-flash-lite-latest"];
        return slowJSON(async function () {
          // the critic: a viewer who only hears the reel
          var crUp = await geminiUpload(crKey, crIn.audio, "audio/ogg", "reels-gen-critique");
          if (crUp.error) { geminiDelete(crKey, ctx, crUp.file); return { error: crUp.error }; }
          var crC;
          try {
            crC = await geminiJSON(crKey, crModels, {
              system_instruction: { parts: [{ text:
"You are an ordinary viewer in Syria scrolling Instagram and Facebook reels. You hear this short reel once, with no picture, and you know nothing about it beforehand.\n" +
"The reel is made of separate moments cut from a longer video and played one after another. You are told only when each moment starts.\n" +
"Listen as a real viewer would, and judge honestly whether the reel gets a clear idea across to you. Do not guess what the makers meant: judge only what you hear.\n" +
"- 'understood': in Arabic, one or two sentences: what this reel told you. If you did not get a clear idea, say so.\n" +
"- 'scores' from 1 to 10: clarity (one clear idea comes across), completeness (no word or sentence cut at the start or end of a moment, no thought left hanging), context (nothing refers to someone or something you never heard about), opening (the first seconds make you want to keep listening), ending (it ends on a complete closing note), flow (the moments connect naturally).\n" +
"- 'issues': each concrete problem, with the moment's number, a kind (" + CRITIC_KINDS.join(", ") + ") and in Arabic what exactly is wrong — quote the words you heard where it helps.\n" +
"- 'overall' from 1 to 10: would this reel get its idea across to people like you. 8 or more only when it truly works.\n" +
"Return ONLY JSON." }] },
              contents: [{ role: "user", parts: [{ file_data: { mime_type: "audio/ogg", file_uri: crUp.file.uri } },
                { text: "Moments start at (seconds): " + crStarts.map(function (t, i) { return (i + 1) + ": " + t.toFixed(1); }).join(", ") }] }],
              generationConfig: { temperature: 0.3, responseMimeType: "application/json", responseSchema: {
                type: "OBJECT", required: ["understood", "scores", "issues", "overall"], propertyOrdering: ["understood", "scores", "issues", "overall"], properties: {
                  understood: { type: "STRING" },
                  scores: { type: "OBJECT", required: ["clarity", "completeness", "context", "opening", "ending", "flow"], properties: {
                    clarity: { type: "INTEGER" }, completeness: { type: "INTEGER" }, context: { type: "INTEGER" }, opening: { type: "INTEGER" }, ending: { type: "INTEGER" }, flow: { type: "INTEGER" } } },
                  issues: { type: "ARRAY", items: { type: "OBJECT", required: ["moment", "kind", "problem"], properties: {
                    moment: { type: "INTEGER" }, kind: { type: "STRING", enum: CRITIC_KINDS }, problem: { type: "STRING" } } } },
                  overall: { type: "INTEGER" } } } }
            }, "critic");
          } finally { geminiDelete(crKey, ctx, crUp.file); }
          if (crC.error) return { error: crC.error };
          await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'critique', datetime('now'))").bind(crUser.email).run();
          var crSc = crC.data.scores || {}, clamp10 = function (x) { return Math.max(1, Math.min(10, Math.round(Number(x) || 1))); };
          var critique = {
            understood: String(crC.data.understood || "").trim().slice(0, 400),
            scores: { clarity: clamp10(crSc.clarity), completeness: clamp10(crSc.completeness), context: clamp10(crSc.context), opening: clamp10(crSc.opening), ending: clamp10(crSc.ending), flow: clamp10(crSc.flow) },
            issues: (Array.isArray(crC.data.issues) ? crC.data.issues : []).slice(0, 12).map(function (x) {
              return { moment: Math.round(Number(x && x.moment)) || 0, kind: CRITIC_KINDS.indexOf(x && x.kind) >= 0 ? x.kind : "unclear", problem: String(x && x.problem || "").trim().slice(0, 300) };
            }),
            overall: clamp10(crC.data.overall)
          };
          if (critique.overall >= 8 || !crM.revise) return { ok: true, critique: critique, moments: null };

          // the editor revises from the text, with the critique in hand
          var crNow = crRuns.map(function (m, i) {
            return "moment " + (i + 1) + " = segments " + m.from + "-" + m.to + " (" + m.why + "): " + crText.slice(m.from - 1, m.to).filter(Boolean).join(" ");
          }).join("\n");
          var crE = await geminiJSON(crKey, crModels, {
            system_instruction: { parts: [{ text:
"You are the video editor of a short vertical summary reel from a long video about an NGO's education and community projects in Syria. The reel's goal is «" + String(crM.goal || "") + "» (" + (MOMENTS_GOALS[crM.goal] || "a clear structure") + "); the idea it must get across: " + String(crM.topic || "").slice(0, 200) + "\n" +
"A viewer who knew nothing about the video heard your current cut and told you what they understood and what went wrong. Revise the cut so that the idea comes across clearly to such a viewer.\n" +
"Compare what the viewer understood with the idea: whatever did not come across needs a clearer or added moment. Fix every issue: a cut word or sentence means widening the run to the sentence's real start or end; missing context means adding the sentence that introduces it, or dropping the moment; weak or unclear moments are replaced by stronger ones from the transcript; fix the order when the flow breaks. Keep the moments that work.\n" +
"You get the full transcript as numbered segments: number [start-end seconds, length] words.\n" +
"'plan': a few short lines on what you change and why, with segment numbers and seconds; add up the seconds. 'moments': the revised runs, in the order the reel plays them.\n" +
momentsRules(crLo, crRoom) + "Return ONLY JSON." }] },
            contents: [{ role: "user", parts: [{ text: "Transcript:\n" + momentsLines(crSegs, crText).join("\n") + "\n\nCurrent cut:\n" + crNow +
              "\n\nThe viewer understood: " + critique.understood + "\nScores: " + JSON.stringify(critique.scores) + ", overall " + critique.overall + "/10\nIssues:\n" +
              critique.issues.map(function (x) { return "- moment " + x.moment + " [" + x.kind + "]: " + x.problem; }).join("\n") }] }],
            generationConfig: { temperature: 0.2, responseMimeType: "application/json", responseSchema: {
              type: "OBJECT", required: ["plan", "moments"], propertyOrdering: ["plan", "moments"], properties: { plan: { type: "STRING" }, moments: MOMENTS_RUNS_SCHEMA } } }
          }, "revise");
          var crNew = crE.error ? [] : momentsRuns(crE.data.moments, crSegs, crText);
          return { ok: true, critique: critique, moments: crNew.length ? crNew : null, plan: crE.error ? "" : String(crE.data.plan || "").slice(0, 1200) };
        });
      }

      /* ---- الأرشيف: Poster Maker وThumbnail Gen ----
         كل DOWNLOAD يرسل مشروع التصميم (JSON، يفتحه للتعديل) ومعاينة صغيرة من صورته:
         [4 بايت طول JSON][JSON {project, tool, template, filename, mime, fileSize, projSize, thumb}][الملف]
         (أول السجلات حفظت الصورة ومشروعها معاً: projSize). يُحفظ في قاعدة ARCHIVE المنفصلة:
         سطر في files (ومعه المعاينة data URL) والملف قطعاً في chunks.
         يرى كل مستخدم ملفاته؛ الـ Owner والـ Comms يرون الكل؛ الـ Owner وحده يحذف. */
      if (path === "/archive" || path.indexOf("/archive/") === 0) {
        if (!env.ARCHIVE) return json({ error: "الأرشيف غير مضبوط" }, 500);
        var arUser = await getSessionUser(env, request);
        if (!arUser) return json({ error: "غير مسجّل دخول" }, 401);
        var arAll = isGlobalRole(arUser.role);

        if (request.method === "POST" && path === "/archive") {
          var arIn = splitAudioBody(await request.arrayBuffer());
          if (!arIn) return json({ error: "طلب غير صالح" }, 400);
          var am = arIn.meta || {}, fSize = Math.floor(Number(am.fileSize) || 0), pSize = Math.floor(Number(am.projSize) || 0);
          if (ARCHIVE_PROJECTS.indexOf(am.project) < 0) return json({ error: "مشروع غير معروف" }, 400);
          if (!(await hasProjectSlug(env, arUser, am.project))) return json({ error: "لا صلاحية" }, 403);
          if (fSize < 1 || fSize > ARCHIVE_MAX_FILE || pSize < 0 || pSize > ARCHIVE_MAX_PROJECT || fSize + pSize !== arIn.audio.byteLength) return json({ error: "حجم غير صالح" }, 400);
          var used = await env.ARCHIVE.prepare("SELECT COALESCE(SUM(size + proj_size), 0) AS b FROM files").first();
          if (used && used.b + fSize + pSize > ARCHIVE_DB_LIMIT * 0.95) return json({ error: "الأرشيف ممتلئ" }, 507);
          var arId = makeToken().slice(0, 32), stmts = [];
          stmts.push(env.ARCHIVE.prepare("INSERT INTO files (id, email, project, tool, template, filename, mime, size, proj_size, thumb) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)").bind(
            arId, arUser.email, am.project, am.project === "thumbnail-gen" ? "thumbnail" : am.project === "business-card" ? "card" : "poster", String(am.template || "").slice(0, 60),
            String(am.filename || "design.png").replace(/[\\/:*?"<>|]/g, "").slice(0, 160), /^(image\/(png|jpeg|webp)|application\/json)$/.test(am.mime) ? am.mime : "image/png",
            fSize, pSize, /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(am.thumb || "") && am.thumb.length < 120000 ? am.thumb : ""));
          [["file", arIn.audio.slice(0, fSize)], ["project", arIn.audio.slice(fSize)]].forEach(function (p) {
            for (var off = 0, seq = 0; off < p[1].byteLength; off += ARCHIVE_CHUNK, seq++)
              stmts.push(env.ARCHIVE.prepare("INSERT INTO chunks (file_id, part, seq, data) VALUES (?1,?2,?3,?4)").bind(arId, p[0], seq, base64(p[1].slice(off, off + ARCHIVE_CHUNK))));
          });
          await env.ARCHIVE.batch(stmts);
          return json({ ok: true, id: arId });
        }

        if (request.method === "GET" && path === "/archive/list") {
          var q = url.searchParams, all = q.get("scope") === "all" && arAll, where = [], args = [];
          if (!all) { where.push("email = ?"); args.push(arUser.email); }
          if (ARCHIVE_PROJECTS.indexOf(q.get("project")) >= 0) { where.push("project = ?"); args.push(q.get("project")); }
          if (q.get("q")) { where.push("(filename LIKE ? OR email LIKE ?)"); args.push("%" + q.get("q").slice(0, 80) + "%", "%" + q.get("q").slice(0, 80) + "%"); }
          if (/^\d{4}-\d{2}-\d{2}$/.test(q.get("from") || "")) { where.push("created_at >= ?"); args.push(q.get("from")); }
          if (/^\d{4}-\d{2}-\d{2}$/.test(q.get("to") || "")) { where.push("created_at < date(?, '+1 day')"); args.push(q.get("to")); }
          var w = where.length ? " WHERE " + where.join(" AND ") : "", off2 = Math.max(0, Math.floor(Number(q.get("offset")) || 0));
          function withArgs(st) { return args.length ? st.bind.apply(st, args) : st; }
          var rows = await withArgs(env.ARCHIVE.prepare("SELECT id, email, project, tool, template, filename, mime, size, proj_size, thumb, created_at FROM files" + w + " ORDER BY created_at DESC LIMIT 30 OFFSET " + off2)).all();
          var cnt = await withArgs(env.ARCHIVE.prepare("SELECT COUNT(*) AS c FROM files" + w)).first();
          var out = { ok: true, scope: all ? "all" : "mine", canAll: arAll, canDelete: arUser.role === "owner", total: cnt ? cnt.c : 0, files: rows.results || [] };
          if (arAll) { var u2 = await env.ARCHIVE.prepare("SELECT COALESCE(SUM(size + proj_size), 0) AS b FROM files").first(); out.usedBytes = u2 ? u2.b : 0; out.limitBytes = ARCHIVE_DB_LIMIT; }
          return json(out);
        }

        if (request.method === "GET" && path === "/archive/blob") {
          var bid = url.searchParams.get("id") || "", part = url.searchParams.get("part") === "project" ? "project" : "file";
          var f = await env.ARCHIVE.prepare("SELECT email, filename, mime FROM files WHERE id = ?1").bind(bid).first();
          if (!f || (!arAll && f.email !== arUser.email)) return json({ error: "غير موجود" }, 404);
          var cs = await env.ARCHIVE.prepare("SELECT data FROM chunks WHERE file_id = ?1 AND part = ?2 ORDER BY seq").bind(bid, part).all();
          var parts = (cs.results || []).map(function (r) { var b = atob(r.data), u8 = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i); return u8; });
          var headers = cors(); headers["Content-Type"] = part === "project" ? "application/json" : f.mime;
          return new Response(new Blob(parts), { headers: headers });
        }

        if (request.method === "POST" && path === "/archive/delete") {
          if (arUser.role !== "owner") return json({ error: "الحذف للـ Owner فقط" }, 403);
          var did = String(((await request.json().catch(function () { return {}; })) || {}).id || "");
          await env.ARCHIVE.batch([env.ARCHIVE.prepare("DELETE FROM chunks WHERE file_id = ?1").bind(did), env.ARCHIVE.prepare("DELETE FROM files WHERE id = ?1").bind(did)]);
          return json({ ok: true });
        }
        return json({ error: "غير موجود" }, 404);
      }

      /* ---- DISC: صورة مرجعية مؤقتة ----
         Magnific يقرأ الصورة المرجعية من رابط عام فقط، فتُحفظ هنا برقم عشوائي (64 خانة hex)
         لعشر دقائق على الأكثر، وتُحذف حين ينتهي الطلب. لا يُعرض شيء غيرها. */
      if (request.method === "GET" && path.indexOf("/tmp-img/") === 0) {
        var tiId = path.slice(9);
        if (!/^[a-f0-9]{64}$/.test(tiId)) return new Response("not found", { status: 404 });
        var ti = await env.DB.prepare("SELECT mime, data FROM tmp_images WHERE id=?1 AND at>datetime('now','-10 minutes')").bind(tiId).first();
        if (!ti) return new Response("not found", { status: 404 });
        var tiBin = atob(ti.data), tiBytes = new Uint8Array(tiBin.length);
        for (var tk = 0; tk < tiBin.length; tk++) tiBytes[tk] = tiBin.charCodeAt(tk);
        return new Response(tiBytes, { headers: { "Content-Type": ti.mime, "Cache-Control": "no-store" } });
      }

      /* ---- DISC: «حوّل لأسلوب DISC» — Magnific API، Nano Banana Pro بدقة 1K ----
         لمن يملك مشروع DISC. JSON {image: data URL (PNG/JPEG/WebP)}. الصورة تُحفظ مؤقتاً
         (/tmp-img) ويُطلب من Magnific تحويلها بـ DISC_STYLE_PROMPT، ثم يُسأل عن المهمة حتى
         تكتمل، وتُعاد الصورة الناتجة. رصيد Magnific مدفوع: حد يومي لكل مستخدم.
         الرد يتدفّق (slowJSON): {ok, image: data URL} أو {error}. */
      if (request.method === "POST" && path === "/disc/restyle") {
        var rsUser = await getSessionUser(env, request);
        if (!rsUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, rsUser, "disc"))) return json({ error: "لا صلاحية" }, 403);
        if (!env.MAGNIFIC_API_KEY) return json({ error: "مفتاح Magnific غير مضبوط" }, 500);
        if ((await usedToday(env, rsUser.email, "magnific")) >= MAGNIFIC_DAILY_MAX) return json({ error: "وصلت للحد اليومي لتحويل الصور (" + MAGNIFIC_DAILY_MAX + "). جرّب بكرا." }, 429);
        var rsIn = await request.json().catch(function () { return null; });
        var rsM = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(rsIn && rsIn.image || "");
        if (!rsM || rsM[2].length > 4 * 1024 * 1024) return json({ error: "صورة غير صالحة أو أكبر من المسموح" }, 400);
        var rsOrigin = new URL(request.url).origin;
        return slowJSON(function () { return magnificRun(env, rsOrigin, rsUser.email, DISC_STYLE_PROMPT, rsM[1], rsM[2], "4:3"); });
      }

      /* ---- DISC نموذج 3: «توليد الصورة» — نفس الطريق (Magnific، Nano Banana Pro 1K) ----
         JSON {scene: وصف المشهد كما يكتبه المستخدم، ref: data URL لصورة الشخصية الافتراضية}.
         البرومبت = DISC_T3_CHARACTER + المشهد + DISC_T3_LAYOUT، فالمفتاح ما بيولّد غير هالشخصية.
         نفس الحد اليومي. الرد يتدفّق (slowJSON): {ok, image: data URL} أو {error}. */
      if (request.method === "POST" && path === "/disc/scene") {
        var scUser = await getSessionUser(env, request);
        if (!scUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, scUser, "disc"))) return json({ error: "لا صلاحية" }, 403);
        if (!env.MAGNIFIC_API_KEY) return json({ error: "مفتاح Magnific غير مضبوط" }, 500);
        if ((await usedToday(env, scUser.email, "magnific")) >= MAGNIFIC_DAILY_MAX) return json({ error: "وصلت للحد اليومي لتوليد الصور (" + MAGNIFIC_DAILY_MAX + "). جرّب بكرا." }, 429);
        var scIn = await request.json().catch(function () { return null; });
        var scText = String(scIn && scIn.scene || "").trim();
        if (!scText) return json({ error: "اكتب وصف المشهد" }, 400);
        if (scText.length > DISC_SCENE_MAX) return json({ error: "وصف المشهد أطول من " + DISC_SCENE_MAX + " حرف" }, 400);
        var scM = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(scIn && scIn.ref || "");
        if (!scM || scM[2].length > 4 * 1024 * 1024) return json({ error: "صورة الشخصية غير صالحة" }, 400);
        var scOrigin = new URL(request.url).origin;
        var scPrompt = DISC_T3_CHARACTER + "\n\nFor this scene: " + scText + "\n\n" + DISC_T3_LAYOUT;
        return slowJSON(function () { return magnificRun(env, scOrigin, scUser.email, scPrompt, scM[1], scM[2], "4:3"); });
      }

      /* ---- 7b6ب) Meeting Transcription: تفريغ الاجتماعات حرفياً (Gemini) ----
         لكل من يملك أداة meeting-transcription. الصفحة تقسم التسجيل لأجزاء من 10 دقائق متداخلة
         وترسل كل جزء وحده: [4 بايت طول JSON][JSON {names, terms, pass}][صوت Ogg Opus].
         names: أسماء (الحاضرين أو الموظفين) لتهجئتها فقط؛ terms: مصطلحات العمل. pass 2 بحرارة أعلى:
         الاختلاف بين تفريغين يدل على الكلمات المشكوك فيها. النموذج الأساسي فقط — نموذج أخف يُفسد
         التفريغ الحرفي بصمت، فالأفضل خطأ واضح يُعاد بعده الجزء. الصوت يُحذف من Google بعد قراءته،
         ولا يُحفظ شيء هنا. الرد يتدفّق (slowJSON): {segments:[{t, speaker, text}], model} أو {error}. */
      if (request.method === "POST" && path === "/meet/transcribe") {
        var mtUser = await getSessionUser(env, request);
        if (!mtUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, mtUser, "meeting-transcription"))) return json({ error: "لا صلاحية" }, 403);
        var mtKey = reelsKey(env);
        if (!mtKey) return json({ error: "مفتاح Gemini غير مضبوط" }, 500);
        if (Number(request.headers.get("Content-Length") || 0) > MOMENTS_MAX_BYTES) return json({ error: "الجزء أكبر من المسموح" }, 413);
        if ((await usedToday(env, mtUser.email, "meeting")) >= MEETING_DAILY_MAX) return json({ error: "وصلت للحد اليومي لتفريغ الاجتماعات. جرّب بكرا." }, 429);
        var mtIn = splitAudioBody(await request.arrayBuffer());
        if (!mtIn || mtIn.audio.byteLength < 1000) return json({ error: "طلب غير صالح" }, 400);
        var mtNames = (Array.isArray(mtIn.meta.names) ? mtIn.meta.names : []).slice(0, 1500).map(function (n) { return String(n || "").replace(/\s+/g, " ").trim().slice(0, 80); }).filter(Boolean);
        var mtTerms = String(mtIn.meta.terms || "").slice(0, 2000), mtPass = mtIn.meta.pass === 2 ? 2 : 1;
        return slowJSON(async function () {
          var up = await geminiUpload(mtKey, mtIn.audio, "audio/ogg", "meeting-transcription");
          if (up.error) { geminiDelete(mtKey, ctx, up.file); return { error: up.error }; }
          var r;
          try {
            var mtModel = ["gemini-flash-latest", "gemini-2.5-flash", "gemini-2.5-pro"].indexOf(mtIn.meta.model) >= 0 ? mtIn.meta.model : "gemini-flash-latest";   // MEET-TEST: model choice while measuring
            r = await geminiStreamJSON(mtKey, mtModel, {   // streamed; the main model or nothing: a lighter one would spoil a word-for-word transcript
              system_instruction: { parts: [{ text:
"You transcribe a recording of a work meeting at Christian Hope Center, an NGO in Syria. The speech is mostly Syrian Arabic, with some English words.\n" +
"Write EXACTLY what is said, word for word, as spoken: Syrian dialect in Arabic script, never turned into Modern Standard Arabic; English words in Latin letters as they are said. Keep every word, including repetitions, false starts and fillers (يعني، اه، هلق). No translation, no correction, no summary, nothing left out, nothing added.\n" +
"NEVER invent or guess words. A word you cannot make out is […]. Where two people talk at once, write what you can hear of each.\n" +
"Split the transcript into segments: a new segment at every change of speaker, and within a long turn at each sentence end. 't' is the segment's start as M:SS from the start of this audio.\n" +
"'speaker': the person's name when you can tell it (people address each other by name, or introduce themselves); otherwise «متحدث 1», «متحدث 2»… used consistently for the same voice.\n" +
(mtNames.length ? "Staff of the organisation, for spelling names correctly when they are spoken (do not assume they are present): " + mtNames.join("، ") + ".\n" : "") +
(mtTerms ? "Terms and names used at work: " + mtTerms + "\n" : "") +
"Return ONLY JSON." }] },
              contents: [{ role: "user", parts: [{ file_data: { mime_type: "audio/ogg", file_uri: up.file.uri } }, { text: "Transcribe this meeting audio." }] }],
              // ten minutes of speech is 5–8k tokens; the cap stops a transcript that starts repeating itself
              generationConfig: { temperature: mtPass === 2 ? 0.6 : 0, maxOutputTokens: 24576, thinkingConfig: { thinkingBudget: 0 }, responseMimeType: "application/json", responseSchema: {
                type: "OBJECT", required: ["segments"], properties: { segments: { type: "ARRAY", items: { type: "OBJECT", required: ["t", "speaker", "text"], propertyOrdering: ["t", "speaker", "text"],
                  properties: { t: { type: "STRING" }, speaker: { type: "STRING" }, text: { type: "STRING" } } } } } } }
            }, "meeting-" + mtPass);
          } finally { geminiDelete(mtKey, ctx, up.file); }
          if (r.error) return { error: r.error };
          await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'meeting', datetime('now'))").bind(mtUser.email).run();
          return { ok: true, model: r.model, segments: ((r.data && r.data.segments) || []).map(function (s) { return { t: String(s.t || ""), speaker: String(s.speaker || ""), text: String(s.text || "") }; }) };
        });
      }

      /* ---- 7b7) Text Transcription: نص الصور عبر Gemini ----
         لكل من يملك أداة text-transcription. الجسم: [4 بايت طول JSON][JSON {lang, sizes, mimes, mode}][الملفات متتالية:
         صور JPEG أو ملفات PDF — PDF يُقرأ كاملاً بصفحاته كمدخل واحد].
         تُرفع الصور كما هي إلى Files API، يقرؤها Gemini بطلب واحد ويعيد نص كل صورة، ثم تُحذف.
         mode: text (نص فقط) | doc (كل صورة وثيقة: بطاقة، جواز…) | auto (Gemini يقرّر لكل صورة)
         | invoice (فاتورة للمحاسبة: تاريخ، رقم، تفاصيل بالإنكليزي، المبلغ الإجمالي — INVOICE_FIELDS).
         للوثيقة يعيد خاناتها {label, value} بترتيبها على الوثيقة. لا يُحفظ شيء من المحتوى هنا.
         الرد يتدفّق (slowJSON): {images:[{text, kind, docType, fields}]} أو {error}. */
      if (request.method === "POST" && path === "/transcribe/images") {
        var txUser = await getSessionUser(env, request);
        if (!txUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!(await hasProjectSlug(env, txUser, "text-transcription"))) return json({ error: "لا صلاحية" }, 403);
        var txKey = transcribeKey(env);
        if (!txKey) return json({ error: "مفتاح Gemini غير مضبوط" }, 500);
        if (Number(request.headers.get("Content-Length") || 0) > TRANSCRIBE_MAX_BYTES) return json({ error: "الصور أكبر من المسموح" }, 413);
        if ((await usedToday(env, txUser.email, "transcribe")) >= TRANSCRIBE_DAILY_MAX) return json({ error: "وصلت للحد اليومي لتفريغ الصور. جرّب بكرا." }, 429);
        var txIn = splitAudioBody(await request.arrayBuffer());
        if (!txIn) return json({ error: "طلب غير صالح" }, 400);
        var txSizes = (Array.isArray(txIn.meta.sizes) ? txIn.meta.sizes : []).map(function (n) { return Math.max(0, Math.floor(Number(n) || 0)); });
        // each file is a JPEG or a PDF (Gemini reads a PDF's pages itself, text layer or scan)
        var txMimes = txSizes.map(function (n, i) { return Array.isArray(txIn.meta.mimes) && txIn.meta.mimes[i] === "application/pdf" ? "application/pdf" : "image/jpeg"; });
        if (!txSizes.length || txSizes.length > TRANSCRIBE_MAX_IMAGES || txSizes.reduce(function (s, n) { return s + n; }, 0) !== txIn.audio.byteLength) return json({ error: "طلب غير صالح" }, 400);
        return slowJSON(async function () {
          var r = await transcribeRun(env, ctx, txKey, txIn.audio, txSizes, txMimes, txIn.meta.lang, txIn.meta.mode);
          if (r.ok) await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'transcribe', datetime('now'))").bind(txUser.email).run();
          return r;
        });
      }

      /* ---- 7b7ب) Text Transcription API: the same reading, for another website's server ----
         POST multipart/form-data: files (1–6 images or PDFs), mode (text | doc | auto | invoice),
         lang (ara | eng | ara+eng), with «Authorization: Bearer <key>». A key belongs to one
         site (api_keys: name, SHA-256 of the key, daily_max, active) and has its own cap over
         24 h; its uses are logged in ai_usage as «api:<name>». Nothing sent is kept.
         Checks fail at once with their HTTP status and {error, code}; the reading itself
         streams (slowJSON: spaces, then the JSON) and a failure there is {error, code: "failed"}
         with 200. The guide for the other site's developers: docs/text-transcription-api.md. */
      if (path === "/api/v1/transcribe") {
        if (request.method !== "POST") return json({ error: "Use POST.", code: "method" }, 405);
        var apC = await apiClient(env, request);
        if (!apC) return json({ error: "Missing, wrong or disabled API key.", code: "unauthorized" }, 401);
        var apKey = transcribeKey(env);
        if (!apKey) return json({ error: "The service is not set up.", code: "unavailable" }, 503);
        if (Number(request.headers.get("Content-Length") || 0) > TRANSCRIBE_MAX_BYTES) return json({ error: "The files are larger than 30 MB in all.", code: "too_large" }, 413);
        if ((await usedToday(env, "api:" + apC.name, "api-transcribe")) >= apC.daily_max) return json({ error: "This key has used its " + apC.daily_max + " requests for the last 24 hours.", code: "daily_limit" }, 429);
        var apForm;
        try { apForm = await request.formData(); } catch (e) { return json({ error: "Send the files as multipart/form-data.", code: "bad_request" }, 400); }
        var apFiles = [];   // «files», repeated, or as PHP names them: files[0], files[1]…
        for (var apE of apForm.entries()) if (/^files?(\[\d*\])?$/.test(apE[0]) && apE[1] && typeof apE[1] === "object" && typeof apE[1].arrayBuffer === "function" && apE[1].size > 0) apFiles.push(apE[1]);
        if (!apFiles.length) return json({ error: "No files: send them in the «files» field.", code: "no_files" }, 400);
        if (apFiles.length > TRANSCRIBE_MAX_IMAGES) return json({ error: "At most " + TRANSCRIBE_MAX_IMAGES + " files per request.", code: "too_many_files" }, 400);
        var apMimes = apFiles.map(apiMime);
        var apBad = apMimes.indexOf("");
        if (apBad >= 0) return json({ error: "«" + (apFiles[apBad].name || "file " + (apBad + 1)) + "» is not a JPEG, PNG, WebP, HEIC or PDF file.", code: "bad_type" }, 415);
        var apMode = String(apForm.get("mode") || "text"), apLang = String(apForm.get("lang") || "ara+eng");
        if (["text", "doc", "auto", "invoice"].indexOf(apMode) < 0) return json({ error: "mode is one of: text, doc, auto, invoice.", code: "bad_mode" }, 400);
        if (["ara", "eng", "ara+eng"].indexOf(apLang) < 0) return json({ error: "lang is one of: ara, eng, ara+eng.", code: "bad_lang" }, 400);
        var apBufs = await Promise.all(apFiles.map(function (f) { return f.arrayBuffer(); }));
        var apSizes = apBufs.map(function (b) { return b.byteLength; }), apAll = new Uint8Array(apSizes.reduce(function (x, y) { return x + y; }, 0)), apOff = 0;
        apBufs.forEach(function (b) { apAll.set(new Uint8Array(b), apOff); apOff += b.byteLength; });
        return slowJSON(async function () {
          var r = await transcribeRun(env, ctx, apKey, apAll.buffer, apSizes, apMimes, apLang, apMode);
          if (!r.ok) return { error: r.error, code: "failed" };
          await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES (?1, 'api-transcribe', datetime('now'))").bind("api:" + apC.name).run();
          return { ok: true, mode: apMode, files: r.images.map(function (im, i) {
            return { name: apFiles[i].name || "", text: im.text, kind: im.kind, docType: im.docType, fields: im.fields };
          }), lite: r.lite };
        });
      }

      /* ---- 7b2) HC-HR: قراءة الهوية الشخصية لإدخالها ----
         من خادم HC-HR لا من متصفح: Authorization: Bearer <HCHR_API_KEY>، وبلا المفتاح لا تعمل.
         الطلب multipart/form-data، الملفات في «files» (صور أو PDF). الرد يتدفّق (slowJSON):
         {ok, kind: "id", doc_type, fields:{…}, text, model, lite} أو {error}. لا يُحفظ شيء من المحتوى هنا. */
      if (request.method === "POST" && path === "/extract/id") {
        if (!env.HCHR_API_KEY) return json({ error: "HCHR_API_KEY is not set" }, 503);
        if (!(await sameSecret(String(request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim(), env.HCHR_API_KEY))) return json({ error: "unauthorized" }, 401);
        var exKey = transcribeKey(env);
        if (!exKey) return json({ error: "Gemini key is not set" }, 500);
        if (Number(request.headers.get("Content-Length") || 0) > EXTRACT_MAX_BYTES + 65536) return json({ error: "files too large" }, 413);
        if ((await usedToday(env, "api:hc-hr", "extract")) >= EXTRACT_DAILY_MAX) return json({ error: "daily limit reached" }, 429);
        var exForm; try { exForm = await request.formData(); } catch (e) { return json({ error: "expected multipart/form-data" }, 400); }
        var exFiles = exForm.getAll("files").filter(function (f) { return f && typeof f.arrayBuffer === "function"; });
        if (!exFiles.length || exFiles.length > EXTRACT_MAX_FILES) return json({ error: "send 1 to " + EXTRACT_MAX_FILES + " files" }, 400);
        if (exFiles.some(function (f) { return EXTRACT_MIMES.indexOf(f.type) < 0; })) return json({ error: "files must be JPEG, PNG, WebP or PDF" }, 415);
        var exBytes = await Promise.all(exFiles.map(function (f) { return f.arrayBuffer(); }));
        var exTotal = exBytes.reduce(function (s, b) { return s + b.byteLength; }, 0);
        if (exTotal > EXTRACT_MAX_BYTES) return json({ error: "files too large" }, 413);
        var exFields = EXTRACT_ID_FIELDS, exProps = { doc_type: { type: "STRING" }, text: { type: "STRING" } };
        exFields.forEach(function (f) { exProps[f[0]] = { type: "STRING" }; });
        var exOrder = ["doc_type"].concat(exFields.map(function (f) { return f[0]; }), ["text"]);
        return slowJSON(async function () {
          var exInline = exTotal <= TRANSCRIBE_INLINE_BYTES;
          var ups = exInline ? [] : await Promise.all(exBytes.map(function (b, i) { return geminiUpload(exKey, b, exFiles[i].type, "hc-hr-id-" + (i + 1)); }));
          var exR;
          try {
            var bad = ups.filter(function (u) { return u.error; })[0];
            if (bad) return { error: bad.error.replace("الصوت", "الملف") };
            var exParts = [];
            exBytes.forEach(function (b, i) {
              exParts.push({ text: "File " + (i + 1) + (exFiles[i].type === "application/pdf" ? " (PDF):" : " (image):") },
                exInline ? { inline_data: { mime_type: exFiles[i].type, data: base64(b) } } : { file_data: { mime_type: exFiles[i].type, file_uri: ups[i].file.uri } });
            });
            exR = await geminiJSON(exKey, ["gemini-flash-latest", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-flash-lite-latest"], {
              system_instruction: { parts: [{ text:
"The files are one person's identity document — usually a Syrian national ID card, front and back, sometimes a passport or family booklet page. Read them together as one document.\n" +
"Fill each field from what is written on it:\n" +
exFields.map(function (f) { return "- '" + f[0] + "': " + f[1] + "."; }).join("\n") + "\n" +
"Names, places and numbers are copied exactly — never guessed, completed or corrected. A field the document does not show, or that you cannot read with certainty, is \"\".\n" +
"Digits: copy every number digit by digit, keeping every zero; in the fields write Western digits (0-9) even when the document uses Arabic-Indic ones (٠١٢٣٤٥٦٧٨٩ — the Arabic zero is a small dot). Dates in the fields are YYYY-MM-DD; when a date's day, month or year cannot be read, the field is \"\".\n" +
"'doc_type' names the document in Arabic (like «بطاقة شخصية سورية» or «جواز سفر سوري»). 'text' is the full transcription of every file in reading order, exactly as written, with a line «— صفحة N —» before each page after the first; a word you cannot read is […].\n" +
"Return ONLY JSON." }] },
              contents: [{ role: "user", parts: exParts }],
              generationConfig: { temperature: 0, maxOutputTokens: 32768, thinkingConfig: { thinkingBudget: 0 }, responseMimeType: "application/json",
                mediaResolution: "MEDIA_RESOLUTION_HIGH",   // the Arabic-Indic zero is a dot that a lower resolution loses
                responseSchema: { type: "OBJECT", required: exOrder, propertyOrdering: exOrder, properties: exProps } }
            }, "extract-id");
          } finally { ups.forEach(function (u) { geminiDelete(exKey, ctx, u.file); }); }
          if (exR.error) return { error: exR.error };
          await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES ('api:hc-hr', 'extract', datetime('now'))").run();
          var d = exR.data || {}, fields = {};
          exFields.forEach(function (f) { fields[f[0]] = String(d[f[0]] == null ? "" : d[f[0]]).trim().slice(0, 400); });
          return { ok: true, kind: "id", doc_type: String(d.doc_type || "").trim().slice(0, 80), fields: fields,
                   text: String(d.text || "").slice(0, 200000), model: exR.model, lite: /lite/.test(exR.model || "") };
        });
      }

      /* ---- 7b2) HC-HR: قراءة الهوية الشخصية لإدخالها ----
         من خادم HC-HR لا من متصفح: Authorization: Bearer <HCHR_API_KEY>، وبلا المفتاح لا تعمل.
         الطلب multipart/form-data، الملفات في «files» (صور أو PDF). الرد يتدفّق (slowJSON):
         {ok, kind: "id", doc_type, fields:{…}, text, model, lite} أو {error}. لا يُحفظ شيء من المحتوى هنا. */
      if (request.method === "POST" && path === "/extract/id") {
        if (!env.HCHR_API_KEY) return json({ error: "HCHR_API_KEY is not set" }, 503);
        if (!(await sameSecret(String(request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "").trim(), env.HCHR_API_KEY))) return json({ error: "unauthorized" }, 401);
        var exKey = transcribeKey(env);
        if (!exKey) return json({ error: "Gemini key is not set" }, 500);
        if (Number(request.headers.get("Content-Length") || 0) > EXTRACT_MAX_BYTES + 65536) return json({ error: "files too large" }, 413);
        if ((await usedToday(env, "api:hc-hr", "extract")) >= EXTRACT_DAILY_MAX) return json({ error: "daily limit reached" }, 429);
        var exForm; try { exForm = await request.formData(); } catch (e) { return json({ error: "expected multipart/form-data" }, 400); }
        var exFiles = exForm.getAll("files").filter(function (f) { return f && typeof f.arrayBuffer === "function"; });
        if (!exFiles.length || exFiles.length > EXTRACT_MAX_FILES) return json({ error: "send 1 to " + EXTRACT_MAX_FILES + " files" }, 400);
        if (exFiles.some(function (f) { return EXTRACT_MIMES.indexOf(f.type) < 0; })) return json({ error: "files must be JPEG, PNG, WebP or PDF" }, 415);
        var exBytes = await Promise.all(exFiles.map(function (f) { return f.arrayBuffer(); }));
        var exTotal = exBytes.reduce(function (s, b) { return s + b.byteLength; }, 0);
        if (exTotal > EXTRACT_MAX_BYTES) return json({ error: "files too large" }, 413);
        var exFields = EXTRACT_ID_FIELDS, exProps = { doc_type: { type: "STRING" }, text: { type: "STRING" } };
        exFields.forEach(function (f) { exProps[f[0]] = { type: "STRING" }; });
        var exOrder = ["doc_type"].concat(exFields.map(function (f) { return f[0]; }), ["text"]);
        return slowJSON(async function () {
          var exInline = exTotal <= TRANSCRIBE_INLINE_BYTES;
          var ups = exInline ? [] : await Promise.all(exBytes.map(function (b, i) { return geminiUpload(exKey, b, exFiles[i].type, "hc-hr-id-" + (i + 1)); }));
          var exR;
          try {
            var bad = ups.filter(function (u) { return u.error; })[0];
            if (bad) return { error: bad.error.replace("الصوت", "الملف") };
            var exParts = [];
            exBytes.forEach(function (b, i) {
              exParts.push({ text: "File " + (i + 1) + (exFiles[i].type === "application/pdf" ? " (PDF):" : " (image):") },
                exInline ? { inline_data: { mime_type: exFiles[i].type, data: base64(b) } } : { file_data: { mime_type: exFiles[i].type, file_uri: ups[i].file.uri } });
            });
            exR = await geminiJSON(exKey, ["gemini-flash-latest", "gemini-flash-latest", "gemini-flash-lite-latest", "gemini-flash-lite-latest"], {
              system_instruction: { parts: [{ text:
"The files are one person's identity document — usually a Syrian national ID card, front and back, sometimes a passport or family booklet page. Read them together as one document.\n" +
"Fill each field from what is written on it:\n" +
exFields.map(function (f) { return "- '" + f[0] + "': " + f[1] + "."; }).join("\n") + "\n" +
"Names, places and numbers are copied exactly — never guessed, completed or corrected. A field the document does not show, or that you cannot read with certainty, is \"\".\n" +
"Digits: copy every number digit by digit, keeping every zero; in the fields write Western digits (0-9) even when the document uses Arabic-Indic ones (٠١٢٣٤٥٦٧٨٩ — the Arabic zero is a small dot). Dates in the fields are YYYY-MM-DD; when a date's day, month or year cannot be read, the field is \"\".\n" +
"'doc_type' names the document in Arabic (like «بطاقة شخصية سورية» or «جواز سفر سوري»). 'text' is the full transcription of every file in reading order, exactly as written, with a line «— صفحة N —» before each page after the first; a word you cannot read is […].\n" +
"Return ONLY JSON." }] },
              contents: [{ role: "user", parts: exParts }],
              generationConfig: { temperature: 0, maxOutputTokens: 32768, thinkingConfig: { thinkingBudget: 0 }, responseMimeType: "application/json",
                mediaResolution: "MEDIA_RESOLUTION_HIGH",   // the Arabic-Indic zero is a dot that a lower resolution loses
                responseSchema: { type: "OBJECT", required: exOrder, propertyOrdering: exOrder, properties: exProps } }
            }, "extract-id");
          } finally { ups.forEach(function (u) { geminiDelete(exKey, ctx, u.file); }); }
          if (exR.error) return { error: exR.error };
          await env.DB.prepare("INSERT INTO ai_usage (email, kind, at) VALUES ('api:hc-hr', 'extract', datetime('now'))").run();
          var d = exR.data || {}, fields = {};
          exFields.forEach(function (f) { fields[f[0]] = String(d[f[0]] == null ? "" : d[f[0]]).trim().slice(0, 400); });
          return { ok: true, kind: "id", doc_type: String(d.doc_type || "").trim().slice(0, 80), fields: fields,
                   text: String(d.text || "").slice(0, 200000), model: exR.model, lite: /lite/.test(exR.model || "") };
        });
      }

      /* ---- 7c) تدقيق إملائي/نحوي عبر Gemini (يعيد نصًّا مصحَّحًا لكل حقل) ---- */
      if (request.method === "POST" && path === "/proofread") {
        var prUser = await getSessionUser(env, request);
        if (!prUser) return json({ error: "غير مسجّل دخول" }, 401);
        if (!env.GEMINI_API_KEY) return json({ error: "مفتاح التدقيق غير مضبوط" }, 500);
        var prb = await request.json();
        var prFields = Array.isArray(prb.fields) ? prb.fields : [];
        prFields = prFields.map(function (f) { return { id: String(f && f.id != null ? f.id : ""), text: String(f && f.text != null ? f.text : "") }; })
                           .filter(function (f) { return f.id && f.text.replace(/\s/g, "") !== ""; });
        if (!prFields.length) return json({ error: "لا يوجد نص للتدقيق" }, 400);

        var sys =
"You are a professional Arabic/English proofreader and grammar editor. You correct spelling, punctuation, spacing, and obvious grammar, and improve wording lightly.\n" +
"You will receive a JSON object {\"fields\":[{\"id\",\"text\"}]}. Return ONLY a JSON object with the SAME shape {\"fields\":[{\"id\",\"text\"}]}, same ids, where each text is the CORRECTED version.\n" +
"HARD RULES:\n" +
"- Preserve EXACTLY the bold markers written as double asterisks **...** (do not add, remove, or move them).\n" +
"- Preserve line breaks (\\n) and the number of lines exactly; correct within each line.\n" +
"- Do NOT change proper nouns, names, places, or organisations (e.g. دير المخلص، أكاديمية الأطفال).\n" +
"- Do NOT change numbers or dates; keep only Western (Arabic) numerals 0-9 — convert any Indic numerals ٠-٩ to Western.\n" +
"- Keep a consistent, respectful tone; avoid mixing direct and indirect address.\n" +
"- If a text is already correct, return it unchanged. Do not add commentary or explanations.";

        var payload = {
          system_instruction: { parts: [{ text: sys }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify({ fields: prFields }) }] }],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json"
          }
        };
        var gr, gd;
        try {
          gr = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=" + env.GEMINI_API_KEY,
            { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
          gd = await gr.json();
        } catch (e) { return json({ error: "تعذّر الاتصال بخدمة التدقيق" }, 502); }
        if (!gr.ok) return json({ error: (gd && gd.error && gd.error.message) || "فشل التدقيق" }, 502);
        var outTxt = "";
        try { outTxt = gd.candidates[0].content.parts[0].text || ""; } catch (e) {}
        var parsed;
        try { parsed = JSON.parse(outTxt); } catch (e) { return json({ error: "ردّ التدقيق غير صالح" }, 502); }
        return json({ ok: true, fields: (parsed && parsed.fields) || [] });
      }

      /* ---- 7d) Guidelines Assistant: تدقيق + تصنيف (خادم-لخادم بسرّ مشترك) ----
         تُنادى من api/process.php لأنّ Gemini محظور جغرافيًّا على سيرفر سوريا؛
         الـWorker على شبكة Cloudflare فيتجاوز الحظر. */
      if (request.method === "POST" && (path === "/ga/process" || path === "/ga/vision")) {
        if (!env.GA_SHARED_SECRET || request.headers.get("x-ga-secret") !== env.GA_SHARED_SECRET) {
          return json({ error: "forbidden" }, 403);
        }
        if (!env.GEMINI_API_KEY) return json({ error: "مفتاح المعالجة غير مضبوط" }, 500);
        var gaBody = await request.json();
        var gaPayload;
        if (path === "/ga/process") {
          var gaItems = (Array.isArray(gaBody.items) ? gaBody.items : [])
            .map(function (x) { return { i: x && x.i, text: String(x && x.text != null ? x.text : "") }; })
            .filter(function (x) { return x.text.replace(/\s/g, "") !== ""; });
          if (!gaItems.length) return json({ ok: true, items: [] });
          gaPayload = {
            system_instruction: { parts: [{ text:
"You format Arabic documents into the Hope Center house style.\n" +
"Input: JSON {\"items\":[{\"i\",\"text\"}]}.\n" +
"For EACH item: (1) lightly correct spelling, punctuation, spacing and obvious grammar WITHOUT changing meaning; keep proper nouns, places and organisations unchanged; keep numbers and dates EXACTLY as written — same digits, same order, same separators (do NOT reorder day/month/year) — only converting Indic numerals ٠-٩ to Western 0-9.\n" +
"(2) assign exactly ONE role from this CLOSED set: عنوان_رئيسي = main title; عنوان_فرعي = section heading; نص = body paragraph; تعداد_ناعم = plain list item; تعداد_خشن = emphasized list item.\n" +
"Return ONLY JSON {\"items\":[{\"i\",\"role\",\"text\"}]} with the SAME i values. No commentary." }] },
            contents: [{ role: "user", parts: [{ text: JSON.stringify({ items: gaItems }) }] }],
            generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
          };
        } else {
          var gaMime = String(gaBody.mime || ""), gaData = String(gaBody.data || "");
          if (!gaMime || !gaData) return json({ error: "لا يوجد ملف" }, 400);
          gaPayload = {
            system_instruction: { parts: [{ text:
"You read an Arabic document (image or PDF) and return its CONTENT as structured blocks.\n" +
"Extract the visible text ONLY (ignore logos, page decoration, letterhead headers/footers).\n" +
"Correct obvious spelling/spacing lightly WITHOUT changing meaning; keep proper nouns; keep numbers and dates EXACTLY as written (same order and separators), only converting Indic numerals ٠-٩ to Western 0-9.\n" +
"Return ONLY JSON {\"blocks\":[...]} where each block is either {\"type\":\"para\",\"role\":ROLE,\"text\":\"...\"} with ROLE in {عنوان_رئيسي,عنوان_فرعي,نص,تعداد_ناعم,تعداد_خشن} or {\"type\":\"table\",\"rows\":[[\"cell\",...],...]} (text cells only). Preserve reading order. No commentary." }] },
            contents: [{ role: "user", parts: [ { inline_data: { mime_type: gaMime, data: gaData } }, { text: "Extract the content per the instructions." } ] }],
            generationConfig: { temperature: 0.2, responseMimeType: "application/json" }
          };
        }
        var gaR, gaD;
        try {
          gaR = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-lite-latest:generateContent?key=" + env.GEMINI_API_KEY,
            { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(gaPayload) });
          gaD = await gaR.json();
        } catch (e) { return json({ error: "تعذّر الاتصال بخدمة المعالجة" }, 502); }
        if (!gaR.ok) return json({ error: (gaD && gaD.error && gaD.error.message) || "فشل المعالجة" }, 502);
        var gaTxt = ""; try { gaTxt = gaD.candidates[0].content.parts[0].text || ""; } catch (e) {}
        var gaParsed; try { gaParsed = JSON.parse(gaTxt); } catch (e) { return json({ error: "ردّ غير صالح" }, 502); }
        return json({ ok: true, items: (gaParsed && gaParsed.items) || [], blocks: (gaParsed && gaParsed.blocks) || [] });
      }

      /* ---- 8) قائمة المشاريع ---- */
      if (request.method === "GET" && path === "/projects") {
        var pa = await getSessionUser(env, request);
        if (!pa) return json({ error: "غير مسجّل دخول" }, 401);
        var list = await getAccessibleProjects(env, pa.email, pa.role);
        return json({ ok: true, projects: list });
      }

      /* ---- 9) إضافة مشروع (Owner فقط) ---- */
      if (request.method === "POST" && path === "/projects/add") {
        var oa = await getSessionUser(env, request);
        if (!oa) return json({ error: "غير مسجّل دخول" }, 401);
        if (oa.role !== "owner") return json({ error: "فقط الـ Owner ينشئ مشاريع" }, 403);
        var pb = await request.json();
        var pname = (pb.name || "").trim();
        var pslug = (pb.slug || "").trim().toLowerCase();
        var ptype = (pb.template_type || "studyzone_v1").trim();
        var pbrand = pb.brand || {};
        if (!pname || !pslug) return json({ error: "الاسم والمعرّف (slug) مطلوبان" }, 400);
        if (!/^[a-z0-9-]+$/.test(pslug)) return json({ error: "المعرّف: أحرف إنجليزية صغيرة وأرقام وشرطات فقط" }, 400);
        var pdup = await env.DB.prepare("SELECT id FROM projects WHERE slug=?1").bind(pslug).first();
        if (pdup) return json({ error: "هذا المعرّف مستخدم مسبقاً" }, 409);
        await env.DB.prepare("INSERT INTO projects (name,slug,brand_json,template_type) VALUES (?1,?2,?3,?4)")
          .bind(pname, pslug, JSON.stringify(pbrand), ptype).run();
        return json({ ok: true });
      }

      /* ---- 10) تعديل مشروع (Owner فقط) ---- */
      if (request.method === "POST" && path === "/projects/update") {
        var ua = await getSessionUser(env, request);
        if (!ua) return json({ error: "غير مسجّل دخول" }, 401);
        if (ua.role !== "owner") return json({ error: "فقط الـ Owner يعدّل المشاريع" }, 403);
        var ub = await request.json();
        var uslug = (ub.slug || "").trim().toLowerCase();
        if (!uslug) return json({ error: "المعرّف (slug) مطلوب" }, 400);
        var existingP = await env.DB.prepare("SELECT id,name,brand_json,template_type FROM projects WHERE slug=?1").bind(uslug).first();
        if (!existingP) return json({ error: "المشروع غير موجود" }, 404);
        var newName = (ub.name !== null && ub.name !== undefined) ? String(ub.name).trim() : existingP.name;
        var newType = (ub.template_type !== null && ub.template_type !== undefined) ? String(ub.template_type).trim() : existingP.template_type;
        var newBrand = (ub.brand !== null && ub.brand !== undefined) ? JSON.stringify(ub.brand) : existingP.brand_json;
        await env.DB.prepare("UPDATE projects SET name=?1, brand_json=?2, template_type=?3 WHERE slug=?4")
          .bind(newName, newBrand, newType, uslug).run();
        return json({ ok: true });
      }

      /* ---- 11) إشعار عند تحميل مشروع: إيميل بمرفقات للـ Owner و Comms ---- */
      if (request.method === "POST" && path === "/notify") {
        var sender = await getSessionUser(env, request);
        if (!sender) return json({ error: "غير مسجّل دخول" }, 401);
        if (!env.MAIL_ENDPOINT || !env.MAIL_SECRET) return json({ error: "خدمة البريد غير مضبوطة (MAIL_ENDPOINT / MAIL_SECRET)" }, 500);

        var nb2 = await request.json();
        var atts = Array.isArray(nb2.attachments) ? nb2.attachments : [];
        var title = (nb2.title || "مشروع بدون عنوان").toString().slice(0, 120);

        // اسم المشروع: من الطلب (المشروع النشط) وإلا من جلسة المُرسِل
        var projName = (nb2.project_name && String(nb2.project_name).trim()) ? String(nb2.project_name).trim() : "";
        if (!projName) { var senderProj = await getProject(env, sender.project_id); projName = senderProj ? senderProj.name : "STUDY ZONE"; }

        // المستلمون ديناميكياً: كل Owner و Comms
        var rcptRows = await env.DB.prepare("SELECT email FROM users WHERE role IN ('owner','comms')").all();
        var recipients = (rcptRows.results || []).map(function (r) { return r.email; });
        if (recipients.length === 0) return json({ error: "لا يوجد مستلمون (Owner/Comms)" }, 400);

        var when = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
        var safeTitle = title.replace(/[<>&]/g, "");
        var safeProj = projName.replace(/[<>&]/g, "");
        var html =
          "<div style='font-family:Arial,sans-serif;direction:rtl;text-align:right'>" +
          "<h2 style='color:#003c54'>مشروع جديد من " + safeProj + "</h2>" +
          "<p><b>المشروع:</b> " + safeProj + "</p>" +
          "<p><b>العنوان:</b> " + safeTitle + "</p>" +
          "<p><b>أنشأه:</b> " + sender.email + "</p>" +
          "<p><b>التوقيت:</b> " + when + "</p>" +
          "<p>الملفات مرفقة بهذا الإيميل (البوستر، الستوري، ملف المشروع).</p>" +
          "</div>";

        var attachments = atts.map(function (a) {
          return { filename: a.filename, content: a.b64 };
        });

        // يُرسَل عبر خدمة التحويل على mail.hcsyria.org لأن Workers لا تتكلم SMTP.
        // اسم المُرسِل يأتي من إعدادات الخدمة، لا من هنا.
        var payload = {
          to: recipients,
          subject: "مشروع جديد: " + safeTitle + " — " + safeProj + " — " + sender.email,
          html: html,
          attachments: attachments,
        };

        var rr = await fetch(env.MAIL_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Auth": env.MAIL_SECRET },
          body: JSON.stringify(payload),
        });
        var rd = {}; try { rd = await rr.json(); } catch (e) {}
        if (!rr.ok) return json({ error: (rd && rd.error) || ("Mailer HTTP " + rr.status) }, 502);
        return json({ ok: true, recipients: recipients.length });
      }

      return json({ error: "Not found" }, 404);
    } catch (e) {
      return json({ error: String((e && e.message) || e) }, 500);
    }
  },
};