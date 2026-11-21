// 모달(패널) 공통: 등록, 열기/닫기, 바깥 클릭·ESC로 닫기
import { $, mount } from './dom.js';
import { emit } from './store.js';

/** 모달 HTML을 #modals 컨테이너에 등록 */
export const registerModal = (html) => mount('modals', html);

export function openModal(id, focusId) {
  $(id).classList.remove('hidden');
  if (focusId) setTimeout(() => { $(focusId).focus(); $(focusId).select?.(); }, 30);
}
export const closeModal = (id) => $(id).classList.add('hidden');

export function initModals() {
  document.addEventListener('click', (e) => {
    const modal = e.target.closest('.modal');
    if (!modal) return;
    if (e.target === modal || e.target.closest('[data-close]')) closeModal(modal.id);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    document.querySelectorAll('.modal:not(.hidden)').forEach((m) => closeModal(m.id));
    emit('escape');
  });
}
