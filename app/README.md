# Планировщик квартиры

Стек: React 19, TypeScript, Vite 8, Three.js 0.187 + React Three Fiber 9, Zustand 5, Vitest, Playwright. Node.js 24, npm 11. Версии зафиксированы в `package-lock.json`.

## Команды

| Что | Команда |
|---|---|
| Установка | `npm install` |
| Запуск | `npm run dev` (http://localhost:5173) |
| Проверка типов | `npm run typecheck` |
| Модульные тесты | `npm test` |
| Браузерные тесты (Chrome и Edge из системы) | `npm run e2e` |
| Сборка | `npm run build` |

Документы: `../SPEC.md`, `../PRD-interior-planner.md`, `../Tasks.md`. Тёмная тема — переменные в `src/index.css`. Скиллы для агента — `.claude/skills`.

## Что есть в интерьере

План и 3D одной комнаты, переходы через двери, отделка стен, покрытие пола, быстрый выбор сверху, режим «Прогулка», каталог мебели и светильников, перенос из каталога мышью, время суток, «Качественный снимок». Приёмка и ограничения — `../docs/ACCEPTANCE.md`.

Замер скорости: `PERF=1 npx playwright test perf.spec.ts --headed`. Снимки: `SNAP=1 npx playwright test evidence.spec.ts --project=chrome`.

## Сохранение проекта

Проект сохраняется в браузере автоматически; при следующем запуске на первом шаге предлагается «Продолжить». Кнопки «Сохранить» и «Открыть» в шапке переносят проект файлом `.json` между компьютерами. Файл проверяется при открытии. Формат — `src/core/projectFile.ts`.

## Публикация и проверки

- `.github/workflows/ci.yml` — типы, линтер, модульные тесты, сборка на каждый пуш и запрос на слияние.
- `.github/workflows/pages.yml` — публикация на GitHub Pages после пуша в `main` (в настройках репозитория: Settings → Pages → Source: GitHub Actions). Адрес: `https://<логин>.github.io/<репозиторий>/`.
- `.github/workflows/e2e.yml` — браузерные тесты в Chrome раз в сутки и по кнопке.
- Тяжёлые режимы («Прогулка», «Качественный снимок») подгружаются при открытии.
