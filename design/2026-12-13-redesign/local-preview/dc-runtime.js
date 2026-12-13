// A small stand-in for the canvas runtime: enough of the .dc.html format to show the boards
// locally — {{holes}}, <sc-for>, <sc-if>, on* handlers, and a DCLogic class with setState.
class DCLogic {
  constructor(props) { this.props = props || {}; this.state = null; this.rerender = () => {}; }
  setState(patch) { this.state = Object.assign({}, this.state, patch); this.rerender(); }
}

const HOLE = /\{\{\s*([^}]+?)\s*\}\}/g;

function lookup(scope, path) {
  if (path === 'true') return true;
  if (path === 'false') return false;
  if (/^-?\d+(\.\d+)?$/.test(path)) return Number(path);
  let value = scope;
  for (const part of path.split('.')) {
    if (value === null || value === undefined) return undefined;
    value = value[part];
  }
  return value;
}

function interpolate(text, scope) {
  return text.replace(HOLE, (_, path) => {
    const value = lookup(scope, path);
    return value === undefined || value === null ? '' : String(value);
  });
}

function renderChildren(source, target, scope) {
  for (const child of Array.from(source.childNodes)) renderNode(child, target, scope);
}

function renderNode(node, target, scope) {
  if (node.nodeType === Node.TEXT_NODE) {
    target.appendChild(document.createTextNode(interpolate(node.textContent, scope)));
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const tag = node.localName === 'template' && node.dataset.sc ? 'sc-' + node.dataset.sc : node.localName;
  // Inside an <svg> a <template> is a foreign element with no .content; its children are its own.
  const source = node.localName === 'template' && node.content ? node.content : node;
  if (tag === 'sc-for') {
    const list = lookup(scope, node.getAttribute('list').replace(HOLE, '$1').trim()) || [];
    const name = node.getAttribute('as');
    list.forEach((item, index) => renderChildren(source, target, Object.assign({}, scope, { [name]: item, $index: index })));
    return;
  }
  if (tag === 'sc-if') {
    if (lookup(scope, node.getAttribute('value').replace(HOLE, '$1').trim())) renderChildren(source, target, scope);
    return;
  }
  const element = node.cloneNode(false);
  for (const attribute of Array.from(node.attributes)) {
    if (attribute.name.startsWith('hint-')) { element.removeAttribute(attribute.name); continue; }
    const whole = attribute.value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
    if (attribute.name.startsWith('on')) {
      element.removeAttribute(attribute.name);
      const handler = whole ? lookup(scope, whole[1]) : null;
      const event = attribute.name.slice(2).toLowerCase();
      if (typeof handler === 'function') element.addEventListener(event, handler);
      continue;
    }
    const value = whole ? lookup(scope, whole[1]) : interpolate(attribute.value, scope);
    if (attribute.name === 'value' && 'value' in element) element.value = value;
    element.setAttribute(attribute.name, value === undefined || value === null ? '' : String(value));
  }
  renderChildren(node, element, scope);
  target.appendChild(element);
}

async function mountBoard(url, host) {
  const text = await (await fetch(url)).text();
  const page = new DOMParser().parseFromString(text.replace(/<sc-(for|if)\b/g, '<template data-sc="$1"').replace(/<\/sc-(for|if)>/g, '</template>'), 'text/html');
  const xdc = page.querySelector('x-dc');
  const helmet = xdc.querySelector('helmet');
  const style = document.createElement('style');
  style.textContent = helmet ? helmet.textContent.replace(/body\{[^}]*\}/g, '') : '';
  if (helmet) helmet.remove();
  const template = document.createElement('template');
  // <sc-for> and <sc-if> are unknown elements, which the HTML parser hoists out of a <table>;
  // a <template> is allowed anywhere, so they are parsed as templates and walked as such.
  template.innerHTML = xdc.innerHTML
    .replace(/<sc-(for|if)\b/g, '<template data-sc="$1"')
    .replace(/<\/sc-(for|if)>/g, '</template>');
  const code = page.querySelector('script[data-dc-script]').textContent;
  const Component = new Function('DCLogic', code + '\nreturn Component;')(DCLogic);
  const component = new Component({});
  // Every draw rebuilds the board, so the field being typed in would lose focus on each pause; its
  // place among the host's nodes and its caret are carried across instead.
  const draw = () => {
    const started = performance.now();
    const active = document.activeElement;
    let path = null, caret = null;
    if (active && active !== host && host.contains(active)) {
      path = [];
      for (let node = active; node !== host; node = node.parentNode) path.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
      try { caret = [active.selectionStart, active.selectionEnd]; } catch (error) { caret = null; }
    }
    host.replaceChildren(style);
    renderChildren(template.content, host, component.renderVals());
    (window.drawTimes = window.drawTimes || []).push(performance.now() - started);
    if (!path) return;
    let node = host;
    for (const index of path) node = node && node.childNodes[index];
    if (!node || typeof node.focus !== 'function') return;
    node.focus({ preventScroll: true });
    if (caret && caret[0] !== null) try { node.setSelectionRange(node.value.length, node.value.length); } catch (error) { /* not a text field */ }
  };
  component.rerender = draw;
  draw();
}

window.mountBoard = mountBoard;
