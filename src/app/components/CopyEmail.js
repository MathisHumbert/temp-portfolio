import gsap from 'gsap';
import { ScrambleTextPlugin } from 'gsap/ScrambleTextPlugin';

import Component from '../classes/Component';

gsap.registerPlugin(ScrambleTextPlugin);

export default class CopyEmail extends Component {
  constructor({ element }) {
    super({
      element,
      elements: {
        link: 'a',
        status: '[role="status"]',
      },
    });
  }

  /**
   * Animations.
   */
  showCopied() {
    const { link, status } = this.elements;
    const label = link.querySelector('span');
    const labelText = label.textContent;
    const labelNodes = [...label.childNodes];
    const copiedText = status.dataset.text;
    const isReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    const scrambleTo = (text) => ({
      scrambleText: { text, chars: 'upperAndLowerCase' },
    });

    status.textContent = copiedText;

    // The fixed width keeps the other links still while the text changes.
    gsap.set(this.element, {
      width: this.element.getBoundingClientRect().width,
    });

    this.timeline = gsap.timeline({
      defaults: { ease: 'none', duration: isReducedMotion ? 0 : 0.6 },
      onComplete: () => {
        // The hover animation targets the original character nodes.
        label.replaceChildren(...labelNodes);
        status.textContent = '';
        gsap.set(this.element, { clearProps: 'width' });
      },
    });

    this.timeline
      .to(label, scrambleTo(copiedText), 0)
      .to(label, scrambleTo(labelText), 2);
  }

  /**
   * Events.
   */
  async onClick(event) {
    event.preventDefault();

    if (this.timeline?.isActive()) return;

    const { href } = this.elements.link;

    try {
      await navigator.clipboard.writeText(href.replace('mailto:', ''));
    } catch {
      window.location.href = href;

      return;
    }

    this.showCopied();
  }

  addEventListeners() {
    this.elements.link.addEventListener('click', this.onClick);
  }
}
