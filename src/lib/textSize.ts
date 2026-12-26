/** '글자 크게' 보기: 이 기기에만 저장. html 에 data-large-text 를 달면 index.css 가 작은 글자를 키운다 */
const KEY = 'fridge-large-text-v1'

export const getLargeText = (): boolean => {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

export function applyLargeText(on: boolean) {
  if (on) document.documentElement.setAttribute('data-large-text', '')
  else document.documentElement.removeAttribute('data-large-text')
}

export function setLargeText(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? '1' : '0')
  } catch {
    /* 저장 못 해도 지금 화면은 바뀐다 */
  }
  applyLargeText(on)
}
