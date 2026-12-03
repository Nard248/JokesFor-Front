import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { mockJokes } from '@/lib/mock-data'
import { Seo } from '@/lib/seo'

export function NotFoundPage() {
  // Pick a random joke for the 404 page (once per mount, not on every render).
  // Lazy useState initializer, not useMemo — memoization isn't guaranteed
  // once-per-mount, so an impure call still needs the state escape hatch.
  const [randomJoke] = useState(() => mockJokes[Math.floor(Math.random() * mockJokes.length)])

  return (
    <div className="page-enter min-h-screen bg-[#F8F6F6] flex flex-col items-center justify-center px-4 text-center">
      <Seo title="Page not found · JokesFor" canonicalPath="/404" />
      {/* Logo */}
      <Link to="/" className="mb-8">
        <img src="/Logos/compact_light.svg" alt="JokesFor" className="h-10" />
      </Link>

      {/* 404 */}
      <h1 className="font-display font-black text-8xl lg:text-[150px] text-[#6A1CF6] leading-none mb-4">
        404
      </h1>

      <h2 className="font-display font-bold text-2xl lg:text-3xl text-[#2E2F2F] mb-3">
        This page doesn't exist
      </h2>

      <p className="text-text-secondary max-w-md mb-8">
        The page you're looking for has pulled a disappearing act. But hey, here's a consolation joke:
      </p>

      {/* Random Joke */}
      <div className="bg-white rounded-[32px] p-6 max-w-md w-full mb-8 shadow-[var(--shadow-card)]">
        {randomJoke.setup ? (
          <>
            <p className="font-semibold text-[#2E2F2F] text-base mb-2">{randomJoke.setup}</p>
            {randomJoke.punchline && (
              <div className="flex gap-3">
                <div className="w-[3px] bg-[#6A1CF6] rounded-full shrink-0" />
                <p className="font-display font-bold italic text-base text-[#6A1CF6]">{randomJoke.punchline}</p>
              </div>
            )}
          </>
        ) : (
          <p className="font-semibold text-[#2E2F2F] text-base">{randomJoke.text}</p>
        )}
      </div>

      {/* Actions */}
      {/* flex-wrap: two xl pills side by side overflow a 320 px screen (MOB-015). */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button variant="pill" size="xl" asChild>
          <Link to="/">Take me home</Link>
        </Button>
        <Button variant="pill-outline" size="xl" asChild>
          <Link to="/search">Try searching</Link>
        </Button>
      </div>
    </div>
  )
}
