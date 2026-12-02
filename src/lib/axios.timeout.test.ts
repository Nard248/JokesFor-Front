/**
 * PERF-004: the shared API instance has a 15 s timeout so a stalled request
 * surfaces an error instead of an endless skeleton; uploads (FormData) and
 * blob downloads are exempt (timeout 0 = none).
 *
 * A capturing adapter records the config the transport would receive, i.e.
 * after every request interceptor has run.
 */
import { describe, it, expect } from 'vitest'
import type { AxiosAdapter, InternalAxiosRequestConfig } from 'axios'
import { api, API_TIMEOUT_MS } from './axios'

function capture() {
  const seen: InternalAxiosRequestConfig[] = []
  const adapter: AxiosAdapter = async (config) => {
    seen.push(config)
    return { data: {}, status: 200, statusText: 'OK', headers: {}, config }
  }
  return { seen, adapter }
}

describe('api instance timeout (PERF-004)', () => {
  it('defaults to 15 000 ms', () => {
    expect(API_TIMEOUT_MS).toBe(15_000)
    expect(api.defaults.timeout).toBe(15_000)
  })

  it('JSON reads and writes carry the 15 s timeout to the transport', async () => {
    const { seen, adapter } = capture()
    await api.get('/jokes/11442/', { adapter })
    await api.post('/jokes/11442/react/', { reaction: 'lol' }, { adapter })
    expect(seen.map((c) => c.timeout)).toEqual([15_000, 15_000])
  })

  it('FormData uploads are exempt (timeout 0)', async () => {
    const { seen, adapter } = capture()
    const form = new FormData()
    form.append('file', new Blob(['x'], { type: 'image/png' }), 'x.png')
    form.append('kind', 'image')
    await api.post('/media/uploads/', form, {
      adapter,
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    expect(seen[0].timeout).toBe(0)
  })

  it('blob downloads (data export, CSV export) are exempt (timeout 0)', async () => {
    const { seen, adapter } = capture()
    await api.get('/users/me/data-export/', { adapter, responseType: 'blob' })
    expect(seen[0].timeout).toBe(0)
  })
})
