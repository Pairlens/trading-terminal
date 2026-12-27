// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What the Web panel looks up in a page: where it is, what is on screen, when
// the post in view was written, and whether a video plays. Runs when the
// terminal asks, answers with one string, and leaves nothing in the page: no
// listener, no global, no way for the page to call back.
;(() => {
  try {
    const H = innerHeight
    const W = innerWidth
    const box = (el) => el.getBoundingClientRect()
    const inView = (r) =>
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > 0 &&
      r.top < H &&
      r.right > 0 &&
      r.left < W

    let icon = ''
    let best = -1
    for (const link of document.querySelectorAll(
      'link[rel~="icon"],link[rel="apple-touch-icon"]',
    )) {
      if (!link.href || !/^https:/.test(link.href)) continue
      const size =
        parseInt(link.sizes?.value || '', 10) ||
        (/\.svg/.test(link.href) ? 64 : 16)
      // Drawn at 16 points, so 32 and 48 are the sharp ones. Bigger costs more
      // and shows the same.
      const score =
        size >= 32 && size <= 96 ? 100 - size / 10 : size > 96 ? 50 : size
      if (score > best) {
        best = score
        icon = link.href
      }
    }

    const text = []
    let letters = 0
    const wanted =
      'article,[role="article"],shreddit-post,shreddit-comment,ytd-watch-metadata,ytd-rich-item-renderer,ytd-video-renderer,h1,h2,h3,p,li,tr,a'
    let looked = 0
    for (const el of document.querySelectorAll(wanted)) {
      if (++looked > 2500 || letters > 12000) break
      const r = box(el)
      if (!inView(r) || r.height > H * 3) continue
      const words = (el.textContent || '').slice(0, 700)
      if (words.length < 3) continue
      letters += words.length
      text.push(words)
    }

    const dates = 'time[datetime],faceplate-timeago[ts]'
    const written = document.querySelectorAll(dates)
    // A list of posts with no tag that says so, like a Telegram channel: a post
    // is the most there is around one date without a second one in it.
    const around = (el) => {
      let post = el
      if (written.length < 2) return post
      for (let up = el.parentElement; up; up = up.parentElement) {
        if (up === document.body || up.querySelectorAll(dates).length > 1) break
        post = up
      }
      return post
    }
    // From where to where a post can be seen. Its top may be under the site's
    // own header, and all of it behind something the site opened on top.
    const shown = (post, r) => {
      const left = Math.max(r.left, 0)
      const wide = Math.min(r.right, W) - left
      const start = Math.max(r.top, 0) + 3
      const step = Math.max(0, Math.min(r.bottom, H) - 3 - start) / 8
      const seen = (i) =>
        [0.5, 0.1, 0.9].some((part) => {
          const top = document.elementFromPoint(
            left + wide * part,
            start + step * i,
          )
          return top !== null && (post.contains(top) || top.contains(post))
        })
      let first = 0
      while (first <= 8 && !seen(first)) first++
      if (first > 8) return null
      let last = 8
      while (last > first && !seen(last)) last--
      return {
        top: first ? start + step * first : r.top,
        bottom: last < 8 ? start + step * last : r.bottom,
      }
    }
    const posts = []
    for (const el of written) {
      if (posts.length >= 40) break
      const own = box(el)
      if (own.bottom < -3 * H || own.top > 4 * H) continue
      const post =
        el.closest(
          'article,[role="article"],shreddit-post,shreddit-comment,li,tr',
        ) || around(el)
      const r = box(post)
      const part = inView(r) && shown(post, r)
      if (!part) continue
      posts.push({
        at: el.getAttribute('datetime') || el.getAttribute('ts'),
        top: Math.round(part.top),
        bottom: Math.round(part.bottom),
        text: (post.textContent || '').slice(0, 400),
      })
    }

    let video = null
    for (const el of document.querySelectorAll('video')) {
      const r = box(el)
      const area = r.width * r.height
      if (el.readyState < 1 || (!el.dataset.plCorner && area < 30000)) continue
      const playing = !el.paused && !el.ended
      const size = area + (playing ? 1e9 : 0)
      if (video && size <= video.size) continue
      video = {
        size,
        playing,
        muted: el.muted || el.volume === 0,
        width: el.videoWidth,
        height: el.videoHeight,
      }
    }

    return JSON.stringify({
      href: location.href,
      title: document.title.slice(0, 300),
      icon: icon.slice(0, 2000),
      ready: document.readyState,
      height: H,
      scroll: Math.round(scrollY),
      text: text.join('\n').slice(0, 14000),
      posts,
      video,
    })
  } catch (error) {
    return JSON.stringify({
      href: location.href,
      failed: String(error).slice(0, 200),
    })
  }
})()
