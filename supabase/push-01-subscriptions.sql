-- ============================================
-- プッシュ通知その1：通知を受け取る端末（購読）を保存するテーブル
-- ============================================
-- 実行タイミング：プッシュ通知を入れたアプリをデプロイする「前」でも「後」でもよい
--   （テーブルが無い間は、通知オンのボタンを押しても保存に失敗するだけで、ほかの画面には影響しない）
-- 実行場所：Supabase の管理画面 > SQL Editor
--
-- 1人が複数の端末（iPhone と PC など）で通知をオンにできるので、端末ごとに1行。
-- endpoint は端末ごとの宛先URL（Apple / Google などの配信サーバー）。p256dh・auth は暗号化の鍵。
-- テーブルは誰からも直接読み書きできず、アプリのサーバー（service role）だけが使う。

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx
  ON public.push_subscriptions (user_id);

-- anon・authenticated からは触れないようにする（service role は RLS を通らない）
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_subscriptions FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS update_push_subscriptions_updated_at ON public.push_subscriptions;
CREATE TRIGGER update_push_subscriptions_updated_at BEFORE UPDATE ON public.push_subscriptions
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
