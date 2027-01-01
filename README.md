# Ravona PWA (راونا)

نسخهٔ وب (PWA) اپلیکیشن **Ravona** — یادداشت صوتی آفلاین با تبدیل گفتار به متن.

این پروژه بر اساس سورس اپ اندروید `ravona-android` پیاده‌سازی شده و جریان‌ها/قابلیت‌های اصلی را روی وب بازسازی می‌کند: ضبط و متن زنده، ورود فایل صوتی، مدیریت یادداشت/پوشه/علاقه‌مندی/سطل زباله، خروجی (TXT/MD/JSON/SRT/VTT/HTML/DOCX/PDF)، بکاپ/بازیابی رمزدار سازگار با فرمت RVN، قفل برنامه، چندزبانه (RTL/LTR) و تم‌ها.

## توسعه

```bash
npm install
npm run dev
npm run build
npm run preview
```

## استقرار روی GitHub Pages

Workflow آماده در `.github/workflows/deploy.yml` قرار دارد. بعد از push به `main`:

1. در GitHub repo: **Settings → Pages → Source: GitHub Actions**
2. دپلوی خودکار اجرا می‌شود.

### دامنه سفارشی

- فایل `public/CNAME` را با دامنه موردنظر بسازید (مثلاً `app.example.com`) و push کنید.
- در DNS یک رکورد `CNAME` به `<username>.github.io` (یا A recordهای GitHub Pages) ثبت کنید.
- در Settings → Pages دامنه را تایید/فعال کنید.
- برای دامنه سفارشی، متغیر محیطی build را `BASE_PATH=/` تنظیم کنید (در workflow یا هنگام build). پیش‌فرض فعلی برای GitHub Project Pages برابر `/ravona-pwa/` است.

## نکته فنی

- داده‌ها محلی در مرورگر (IndexedDB/localStorage) ذخیره می‌شوند.
- تبدیل گفتار زنده از Web Speech API مرورگر استفاده می‌کند (بهتر روی Chrome/Edge).
- بکاپ رمزگذاری‌شده با AES-256-GCM + PBKDF2-HMAC-SHA256 (سازگار با فرمت RVN اندروید) تولید/بازیابی می‌شود.
