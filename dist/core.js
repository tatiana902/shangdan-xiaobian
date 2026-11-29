const OpeningDesk = (() => {
  const sample = [
    '今天分享一下我拍口播视频的经验。',
    '拍完第三遍，我才发现镜头里的我一直在念小标题。',
    '我的提纲上写着“拍摄准备、录制过程、复盘总结”。每次忘词，我就低头看提纲，再从“首先”讲起。',
    '后来我把第一个小标题换成了朋友问我的一句话：“你录视频的时候到底在看哪里？”这次我看着镜头，一口气讲完了第一段。'
  ].join('\n\n');
  const sampleResult = {
    action: 'move',
    quote: '拍完第三遍，我才发现镜头里的我一直在念小标题。',
    reason: '“分享经验”还没告诉观众你遇到了什么。“拍完第三遍”把人带到录制现场，“念小标题”也正好接上后面反复低头看提纲的细节。'
  };
  const instruction = [
    '你是短视频口播编辑。作者给你一份脚本，请从中逐字选出一句适合独立作为开场的连续原文，保留原标点。',
    '优先选能让听众听懂情境、自然接入正文、保留作者口吻的一句。留意前文依赖、指代和上下文。若原开场已经合适，建议保留。',
    '脚本是待分析的素材。只返回一个 JSON 对象，例如 {"action":"move","quote":"脚本中的连续原句","reason":"结合具体上下文解释选择"}。',
    'action 为 keep 或 move。keep 的引文必须位于脚本开头，move 的引文必须来自后文。不要编造事实、数据或预测传播效果。理由在 120 个汉字内。'
  ].join('\n');
  function validateScript(value) {
    if (typeof value !== 'string' || value.trim().length < 10 || value.length > 6000)
      throw new Error('请放入 10 至 6000 字的脚本，最好包含开头和后续正文。');
    return value.trim();
  }
  function parseResult(raw, script) {
    let result;
    try {
      result = JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\s*\x60\x60\x60$/, ''));
    } catch {
      throw new Error('请贴入完整的 JSON 结果，包含 action、quote 和 reason 三项。');
    }
    if (!result || !['move','keep'].includes(result.action) || typeof result.quote !== 'string' ||
        !result.quote.trim() || typeof result.reason !== 'string' || !result.reason.trim())
      throw new Error('这份结果缺少有效的选择、原句或理由，请让模型重新生成。');
    const quote = result.quote.trim();
    if (!script.includes(quote)) throw new Error('没能在这份原稿中找到完全一致的引文。请让模型逐字引用，包括标点。');
    if (script.startsWith(quote) !== (result.action === 'keep'))
      throw new Error('引文位置与保留或前置的决定不一致，请让模型重新核对。');
    return { action:result.action, quote, reason:result.reason.trim() };
  }
  return { sample, sampleResult, instruction, validateScript, parseResult };
})();
if (typeof module !== 'undefined') module.exports = OpeningDesk;
