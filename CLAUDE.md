# 規則索引

本倉庫的規則在 `.cursor/rules/`，以原文為准。

| 檔案 | 何時讀 |
| --- | --- |
| [project.mdc](.cursor/rules/project.mdc) | 始終。站點功能清單、目錄欄位、介面與專案邊界。 |
| [app.mdc](.cursor/rules/app.mdc) | 改 `public/`、根目錄 `index.html`、`src/`、`functions/` 或 `migrations/`。前端與後端約定合在這一份。 |
| [ops.mdc](.cursor/rules/ops.mdc) | 始終。部署、密鑰、回報腳本、Git 工作流，以及代碼審查。 |

一次改動跨多個範圍時，把相關規則都讀完再動手。
