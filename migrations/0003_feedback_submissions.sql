-- 每次建立回報記一筆（只存使用者與時間），「每人滾動一小時 5 條」的限流從這裡計數。
-- 刪除回報不動這張表：刪掉的回報照樣佔配額，「送出→刪除」不會讓配額回來。
-- 上線時把現有回報補登進來，限流視窗從第一刻起就算得準。
CREATE TABLE feedback_submissions (
  user_id    TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);

-- 限流按 (user_id, created_at) 數最近一小時的筆數；沒有這個索引就是全表掃描。
CREATE INDEX idx_feedback_submissions_user ON feedback_submissions (user_id, created_at);

INSERT INTO feedback_submissions (user_id, created_at)
SELECT user_id, created_at FROM feedback;
