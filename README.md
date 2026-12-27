# التوفيق ميديا | Tawfiq Media

الموقع التحريري الرسمي للتوفيق ميديا، بمنصتين لغويتين: العربية والفرنسية.

## التقنية والبنية
- React 19 + Vite للواجهة العامة ولوحة التحرير.
- Cloudflare Workers لتقديم الموقع وواجهة الـAPI.
- Cloudflare D1 لتخزين المقالات والترجمات والأقسام والطاقم وحسابات المحررين.
- Cloudflare R2 لتخزين صور المقالات والطاقم والوسائط.
- مصادقة Cloudflare-native بجلسات آمنة وملفات ارتباط HttpOnly، مع صلاحيات حسب الدور.

## تشغيل المشروع محليًا
```bash
npm install
npm run dev
```

## البناء
```bash
npm run build
npm run preview
```

## الواجهات
- الموقع العام: https://tawfiq-media.net
- لوحة التحرير: https://tawfiq-media.net/admin
- API: https://api.tawfiq-media.net

## إدارة المحتوى
تُدار المقالات من لوحة `/admin`: إنشاء مسودات، تحرير النص العربي والفرنسي، اختيار القسم وصورة الغلاف، إرسال المادة للمراجعة، النشر أو الأرشفة. وتدعم اللوحة مكتبة الوسائط، الفيديوهات المرتبطة بالمقالات، بيانات الطاقم الصحفي، وحسابات الفريق وصلاحياتهم.

## النشر من فيسبوك
يدعم الخادم استقبال Webhook من صفحة فيسبوك واستيراد المنشورات الجديدة إلى قاعدة البيانات، مع نقل الصور والفيديوهات المدعومة إلى R2. يتطلب تفعيل ذلك إعداد Meta App ID وMeta App Secret من لوحة الإدارة ثم إكمال تفويض مدير الصفحة وتهيئة Webhook في لوحة Meta. لا يعتبر التكامل نشطًا قبل إتمام هذه الخطوات.

## الملفات الأساسية
- `src/App.jsx`: الموقع العام، التنقل، البحث، صفحات المقالات والأقسام.
- `src/AdminPage.jsx`: تسجيل الدخول وتفعيل الحساب وتغيير كلمة المرور.
- `src/admin/CmsPanel.jsx`: مركز إدارة المحتوى والوسائط والطاقم والمستخدمين.
- `src/data/site.js`: الهوية والنصوص والقوائم والأقسام بالعربية والفرنسية.
- `src/styles.css`: الهوية البصرية والتصميم المتجاوب.
- `api/worker.js`: واجهة الـAPI والمصادقة وإدارة البيانات والتكاملات.
- `migrations/`: تغييرات قاعدة بيانات D1.

لا تُدرج بيانات دخول أو مفاتيح سرية داخل ملفات GitHub. أضف أسرار التشغيل من Cloudflare Secrets فقط.

## Editorial preview candidate

This branch is a review candidate: do not merge or deploy to production until the visual direction has been approved and the remaining administration, accessibility, SEO and performance checks have been completed.

- `npm test` runs the public Worker against an isolated, in-memory SQLite database (Node 22+). No connection to production D1 or R2 is used.
- `npm run build` creates the public bundle and splits the administration entry into a separate chunk.
- Optional browser checks: install Playwright locally, run `npx playwright install chromium`, then `node tests/browser-preview.test.mjs`. You can supply `CHROMIUM_PATH` or `PLAYWRIGHT_MODULE` to use an existing browser installation. The harness intercepts API and asset requests; it never publishes fixtures or writes production analytics. The screenshots and layout results are stored in the ignored `.preview/` directory.
- The optional `PREVIEW_FIXTURES` directory is not part of the production build. The data in tests is synthetic and exists solely for verification.

## Public interface checks

- Run `npm run typecheck` for the new TypeScript components, `npm run lint` for the frontend and tests plus Worker syntax, then `npm test` and `npm run build`.
- Use `FULL_LAYOUT=1 node tests/browser-preview.test.mjs` after building to include all nine viewport widths in the inner-page matrix. The browser setup described above also applies to `node tests/admin-preview.test.mjs`.
- The public layout lives in `src/components/Chrome.tsx`, story rendering in `src/components/news.tsx`, shared shadcn/ui primitives in `src/components/ui`, and the deferred Embla carousel in `src/components/Rail.tsx`. Keep the home request in `index.html` in sync with the feed in `src/App.jsx`.
- JPEG conversion to WebP in the media library is optional. It only affects the new file selected for upload. Existing R2 objects and the API contract remain unchanged.

### إعداد تسجيل الدخول على Cloudflare

يُستخدم `AUTH_SETUP_SECRET` لتفعيل حساب المدير المعلّق فقط. يتطلب حفظ كلمات المرور الجديدة والتحقق منها أيضًا سرًا مستقلًا وثابتًا باسم `AUTH_PASSWORD_PEPPER_V1` على خادم API، قيمته 32 بايت عشوائية بترميز Base64. احتفظ به عبر عمليات النشر ولا تستبدله عند تغيير رمز التفعيل. فقدانه يستلزم إعادة تعيين كلمات مرور الحسابات المرتبطة به.
