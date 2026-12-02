IOMASTAVKA FILE 24

Важно: токен API-CLOUD не вшивается в GitHub/ZIP. На Render добавьте переменную окружения API_CLOUD_FTS_TOKEN со своим токеном.

Примечание: документированный API-CLOUD FTS v2 предназначен для проверки таможенного оформления автомобилей по VIN, а не для поиска ТН ВЭД. Поэтому проверка ТН ВЭД в приложении использует актуальный web-поиск по ФТС/ЕЭК и официальным источникам, а API-CLOUD хранится серверно для FTS-задач, где он действительно применим.

Запуск: node server.js

## Render environment
AI is strictly free-only. Use OpenRouter Free, or activate Groq/Gemini only while the account is on a confirmed Free plan. Paid AI APIs are not called even if old keys remain in Render. The TN VED checker uses official web sources and free AI analysis; API-CLOUD FTS v2 is for vehicle/VIN tasks, not tariff lookup.
