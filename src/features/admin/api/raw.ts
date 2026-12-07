// The only place for raw HTTP calls on the session's axios instance, for the operations the SDK cannot send (probe T2, section 3).
import type { Api } from '@jellyfin/sdk'
import type { AxiosResponse } from 'axios'

export interface RawRequest {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE'
  /** Path below the server address, with a leading slash. */
  url: string
  params?: Record<string, string | number | boolean | undefined>
  data?: unknown
  contentType?: string
  /** `text` keeps the answer as text (a log file is never parsed as JSON); `blob` for a download. */
  responseType?: 'text' | 'blob'
}

/** One authorized request. Jellyfin allows any origin, so the token travels in the Authorization header, never in the URL. */
export function rawRequest<T = unknown>(api: Api, req: RawRequest): Promise<AxiosResponse<T>> {
  return api.axiosInstance.request<T>({
    baseURL: api.basePath,
    method: req.method,
    url: req.url,
    params: req.params,
    data: req.data,
    headers: {
      Authorization: api.authorizationHeader,
      ...(req.contentType ? { 'Content-Type': req.contentType } : {}),
    },
    // The body is sent as given (base64 text stays text).
    transformRequest: req.contentType && req.contentType !== 'application/json' ? [(d: unknown) => d] : undefined,
    responseType: req.responseType,
    transformResponse: req.responseType === 'text' ? [(d: unknown) => d] : undefined,
  })
}

/** `POST /Plugins/{id}/Configuration`: the SDK method has no body parameter, so it would send an empty body. */
export async function updatePluginConfiguration(api: Api, pluginId: string, config: object): Promise<void> {
  await rawRequest(api, {
    method: 'POST',
    url: `/Plugins/${encodeURIComponent(pluginId)}/Configuration`,
    data: config,
    contentType: 'application/json',
  })
}

/** Base64 text (no data: prefix) of a file; the server wants an image as base64 text, not as bytes. */
export function fileToBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'))
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      resolve(result.slice(result.indexOf(',') + 1))
    }
    reader.readAsDataURL(file)
  })
}

/** `POST /Branding/Splashscreen`: base64 text with the image's content type (the SDK sends a File, which gives a 500). */
export async function uploadSplashscreen(api: Api, image: Blob): Promise<void> {
  await rawRequest(api, {
    method: 'POST',
    url: '/Branding/Splashscreen',
    data: await fileToBase64(image),
    contentType: image.type || 'image/png',
  })
}

/** `POST /UserImage?userId=`: the same base64 form. */
export async function uploadUserImage(api: Api, userId: string, image: Blob): Promise<void> {
  await rawRequest(api, {
    method: 'POST',
    url: '/UserImage',
    params: { userId },
    data: await fileToBase64(image),
    contentType: image.type || 'image/png',
  })
}
