import { makeBook } from './books'
const titles = [
  [
    '山间来信',
    'Letters from the Mountains',
    `第一章 山路
清晨，我沿着山路向北走。雾还没有散，松针上的水珠映着一点微光。
过了石桥，溪水的声音渐渐远了。山腰有一间小屋，窗前晒着一排刚洗过的茶杯。
我坐下来，想给你写一封信。山风翻动纸页，像是已经知道了我要说的话。
第二章 归途
傍晚，太阳落到了山的另一边。远处有人提着一盏灯，慢慢走过田埂。
回到桥边时，我又听见了溪水。明天寄出这封信，你也会听见吗？`,
  ],
  [
    'The Night Window',
    'A city after dark',
    `Chapter One
From the last train, every lit window looked like a small stage. A woman watered a fern. A boy held a paper bird against the glass.
At my stop the platform was empty. Across the street a baker was already measuring flour for the morning.
Chapter Two
I walked the last block slowly. In my own dark window, the first light of day was gathering.`,
  ],
  [
    '海邊手記',
    'Notes from the Shore',
    `序章
潮水退去以後，沙灘上留下了細細的紋路。我把鞋子提在手裡，沿著海岸向前走。
第一章 潮聲
岸邊的小船還在輕輕搖晃。有人拾起一枚貝殼，放在耳旁，像在等一封很久以前寄出的信。
日光落在水面上。此刻，風和海都有了自己的聲音。`,
  ],
]
export function starterBooks() {
  return titles.map(([title, subtitle, source], i) => ({
    ...makeBook(title, source, 'utf-8'),
    id: 'sample-' + i,
    cover: i,
    subtitle,
    sample: true,
    added: 3 - i,
  }))
}
