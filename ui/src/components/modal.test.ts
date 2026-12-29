// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { modalOpen } from './modal'

it('is true only while a dialog is open', () => {
  document.body.innerHTML = '<dialog></dialog>'
  expect(modalOpen()).toBe(false)
  document.body.innerHTML = '<dialog open></dialog>'
  expect(modalOpen()).toBe(true)
})
