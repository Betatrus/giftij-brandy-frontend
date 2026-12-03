import { NextRequest, NextResponse } from "next/server"
import { fetchProductSummaries } from "@/lib/api/products"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  const query = (request.nextUrl.searchParams.get("q") ?? "").trim().toLocaleLowerCase()
  const category = request.nextUrl.searchParams.get("category") ?? undefined

  if (query.length < 1) {
    return NextResponse.json({ suggestions: [] })
  }

  // Suggestions are always sourced from the published storefront catalogue.
  // Only real product names are returned; no categories or generated phrases.
  const products = await fetchProductSummaries({ category })
  const matches = products
    .filter((product) => product.name?.toLocaleLowerCase().includes(query))
    .map((product) => {
      const name = product.name.trim()
      const lowerName = name.toLocaleLowerCase()
      const startsWith = lowerName.startsWith(query)
      const wordStartsWith = lowerName.split(/\s+/).some((word) => word.startsWith(query))
      const featured = (product.featuredFlags ?? []).length > 0
      return {
        name,
        slug: product.slug,
        score: (startsWith ? 100 : 0) + (wordStartsWith ? 30 : 0) + (featured ? 5 : 0) + (product.inStock ? 2 : 0),
      }
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, 7)
    .map(({ name, slug }) => ({ name, slug }))

  return NextResponse.json({ suggestions: matches }, {
    headers: { "Cache-Control": "no-store" },
  })
}
