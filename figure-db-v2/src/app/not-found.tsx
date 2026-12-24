import Link from 'next/link';
export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <h1 className="text-[30px]">빈 선반입니다</h1>
        <p className="mt-2 text-ink2">주소가 틀렸거나 삭제된 페이지입니다.</p>
        <Link href="/" className="mt-5 inline-block font-semibold underline underline-offset-4">내 진열장으로</Link>
      </div>
    </main>
  );
}
