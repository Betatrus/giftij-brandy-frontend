"use client"

import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import styles from "./shop-search.module.css"

type ProductSuggestion = { name: string; slug: string }

export function ShopSearch({
  initialQuery,
  category,
  placeholder,
}: {
  initialQuery: string
  category?: string
  placeholder: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(initialQuery)
  const [suggestions, setSuggestions] = useState<ProductSuggestion[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isOpen, setIsOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)

  useEffect(() => {
    setValue(initialQuery)
  }, [initialQuery])

  useEffect(() => {
    const query = value.trim()
    if (!query) {
      setSuggestions([])
      setIsLoading(false)
      setIsOpen(false)
      setActiveIndex(-1)
      return
    }

    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setIsLoading(true)
      try {
        const params = new URLSearchParams({ q: query })
        if (category) params.set("category", category)
        const response = await fetch(`/api/product-suggestions?${params.toString()}`, {
          cache: "no-store",
          signal: controller.signal,
        })
        if (!response.ok) throw new Error("Unable to load product suggestions")
        const data = await response.json() as { suggestions?: ProductSuggestion[] }
        setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : [])
        setIsOpen(true)
        setActiveIndex(-1)
      } catch (error) {
        if (!controller.signal.aborted) {
          setSuggestions([])
          setIsOpen(true)
        }
      } finally {
        if (!controller.signal.aborted) setIsLoading(false)
      }
    }, 180)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [value, category])

  function navigateToResults(query: string) {
    const cleanQuery = query.trim()
    const params = new URLSearchParams(searchParams.toString())
    if (category) params.set("category", category)
    else params.delete("category")
    if (cleanQuery) params.set("q", cleanQuery)
    else params.delete("q")
    setIsOpen(false)
    router.push(params.size > 0 ? `${pathname}?${params.toString()}` : pathname, { scroll: false })
  }

  function chooseSuggestion(suggestion: ProductSuggestion) {
    setIsOpen(false)
    router.push(`/product/${encodeURIComponent(suggestion.slug)}`)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      chooseSuggestion(suggestions[activeIndex])
      return
    }
    navigateToResults(value)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" && suggestions.length) {
      event.preventDefault()
      setIsOpen(true)
      setActiveIndex((index) => (index + 1) % suggestions.length)
    } else if (event.key === "ArrowUp" && suggestions.length) {
      event.preventDefault()
      setActiveIndex((index) => index <= 0 ? suggestions.length - 1 : index - 1)
    } else if (event.key === "Escape") {
      setIsOpen(false)
      setActiveIndex(-1)
    }
  }

  function clearSearch() {
    setValue("")
    setSuggestions([])
    setIsOpen(false)
    inputRef.current?.focus()
    navigateToResults("")
  }

  return (
    <section className={styles.searchSection} aria-label="Product search">
      <form className={styles.searchForm} onSubmit={handleSubmit} role="search">
        <span className={styles.searchIcon} aria-hidden="true">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.3-3.3" />
          </svg>
        </span>
        <input
          ref={inputRef}
          className={styles.searchInput}
          type="search"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onFocus={() => { if (value.trim()) setIsOpen(true) }}
          onBlur={() => window.setTimeout(() => setIsOpen(false), 140)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label={placeholder}
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls="giftij-product-suggestions"
          autoComplete="off"
          spellCheck="false"
        />
        <div className={styles.trailing}>
          {isLoading && <span className={styles.spinner} aria-label="Loading suggestions" />}
          {value && (
            <button type="button" className={styles.clearButton} onClick={clearSearch} aria-label="Clear search">×</button>
          )}
        </div>
        {isOpen && value.trim() && (
          <div className={styles.suggestions} id="giftij-product-suggestions" role="listbox" aria-label="Matching products">
            {suggestions.length ? suggestions.map((suggestion, index) => (
              <button
                type="button"
                key={suggestion.slug}
                className={`${styles.suggestion} ${activeIndex === index ? styles.activeSuggestion : ""}`}
                role="option"
                aria-selected={activeIndex === index}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => chooseSuggestion(suggestion)}
              >
                <span className={styles.suggestionIcon} aria-hidden="true">⌕</span>
                <span>{suggestion.name}</span>
              </button>
            )) : (
              !isLoading && <p className={styles.noSuggestions}>No matching product names found.</p>
            )}
          </div>
        )}
      </form>
      <p className={styles.searchHint}>Search by product name. Choose a product to view it.</p>
    </section>
  )
}
