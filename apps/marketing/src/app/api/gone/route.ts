/**
 * 410 Gone for addresses left over from whoever owned bookalyze.com before us: a Japanese spam
 * shop whose links (`/?v=68713237329`, `/?k=…`) Google still crawls by the tens of thousands.
 * Without this they'd show our home page with a 200 and stay in Google's index as junk copies of
 * it. `next.config.ts` sends them here (spamQueryRewrites). 410 tells Google they're gone for good.
 */
export function GET() {
  return new Response("Gone\n", {
    status: 410,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "X-Robots-Tag": "noindex",
      "Cache-Control": "public, max-age=86400, s-maxage=31536000",
    },
  });
}

export const HEAD = GET;
