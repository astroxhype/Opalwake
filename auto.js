import { mount } from './kit.js';
export * from './kit.js';

if (document.readyState==='loading') {
  document.addEventListener('DOMContentLoaded',()=>mount(),{once:true});
} else {
  mount();
}
