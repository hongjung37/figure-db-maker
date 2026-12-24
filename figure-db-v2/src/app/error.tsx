'use client';
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-[28px]">화면을 그리지 못했습니다</h1>
        <p className="mt-2 max-w-[48ch] text-ink2">데이터는 그대로 있습니다. 다시 시도해도 같으면 터미널에 나온 오류를 확인해 주세요.</p>
        <button type="button" onClick={reset} className="mt-5 rounded-ctl bg-btn px-4 py-2 font-semibold text-btnink">다시 시도</button>
      </div>
    </main>
  );
}
