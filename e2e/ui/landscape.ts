import type { Browser } from 'playwright-core'

/** A drawn landscape: sky, sun, two ridges and water. */
export async function landscape(browser: Browser, width: number, height: number, hue: number): Promise<Buffer> {
  const page = await browser.newPage()
  const data: string = await page.evaluate(
    ({ width, height, hue }) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const c = canvas.getContext('2d')!
      const sky = c.createLinearGradient(0, 0, 0, height * 0.7)
      sky.addColorStop(0, `hsl(${hue} 55% 45%)`)
      sky.addColorStop(1, `hsl(${hue - 180} 80% 76%)`)
      c.fillStyle = sky
      c.fillRect(0, 0, width, height)
      c.fillStyle = 'hsl(44 100% 80%)'
      c.beginPath()
      c.arc(width * 0.68, height * 0.34, width * 0.09, 0, Math.PI * 2)
      c.fill()
      for (const [base, tall, light] of [[0.62, 0.22, 34], [0.7, 0.14, 22]]) {
        c.fillStyle = `hsl(${hue} 35% ${light}%)`
        c.beginPath()
        c.moveTo(0, height)
        for (let x = 0; x <= width; x += width / 8) c.lineTo(x, height * (base - tall * Math.abs(Math.sin((x / width) * 5 + light))))
        c.lineTo(width, height)
        c.fill()
      }
      c.fillStyle = `hsl(${hue} 45% 30%)`
      c.fillRect(0, height * 0.74, width, height * 0.26)
      c.strokeStyle = 'rgba(255,230,190,.5)'
      c.lineWidth = height / 200
      for (let i = 0; i < 9; i++) {
        c.beginPath()
        c.moveTo(width * (0.6 + 0.008 * i), height * (0.77 + 0.025 * i))
        c.lineTo(width * (0.76 - 0.008 * i), height * (0.77 + 0.025 * i))
        c.stroke()
      }
      return canvas.toDataURL('image/jpeg', 0.85).split(',')[1]
    },
    { width, height, hue },
  )
  await page.close()
  return Buffer.from(data, 'base64')
}
