// "审核" applies only to the cited source page. No review is claimed for this index.
const entry=id=>'https://www.dayi.org.cn/cmedical/'+id;
export const sources={
  onion:['高校资料','西湖大学神农阿尔法 · 葱的基原','https://shennongalpha.westlake.edu.cn/knowledge/nmm-08fp'],
  con:['审核问答','苏惠萍 · 疏风解表的食物有哪些','https://m.dayi.org.cn/qa/342381.html'],
  cb:['古籍','《本草便读》葱白条','https://zh.wikisource.org/zh/本草便讀'],
  shape:['古籍','《本草乘雅半偈》卷六 · 葱','https://ctext.org/wiki.pl?chapter=816522&if=gb&remap=gb'],
  root:['古籍','《本经逢原》卷三 · 菜部','https://ctext.org/wiki.pl?chapter=594911&if=en&remap=gb'],
  raw:['古籍汇引','《历代本草药性汇解》葱白条，转引《本草纲目》','https://yibian.hopto.org/cn/shu/?sid=75725'],
  yin:['药监科普','广东省药品监督管理局事务中心 · 中药“药引”知多少','https://www.anan.gov.cn/anan/mrkpnew/202301/781a474d8d5142dbb292bb6950fe741c.shtml'],
  xu:['机构科普','北京市中医药管理局 · 葱须','https://zyj.beijing.gov.cn/sy/whkp/202608/t20260824_4834571.html'],
  jg:['审核词条','中国医药信息查询平台 · 桔梗',entry(301501)],
  jg2:['机构科普','上海市虹口区 · 桔梗','https://www.shhk.gov.cn/xwzx/002008/002008040/20230911/140e7ae7-4968-4e84-a00c-51a5e7a4cb4d.html'],
  nx:['审核词条','中国医药信息查询平台 · 牛膝',entry(306234)],
  nx2:['高校资料','南京中医药大学 · 牛膝','https://zwy.njucm.edu.cn/2025/0606/c4723a156646/pagem.htm'],
  hq:['审核词条','中国医药信息查询平台 · 黄芪',entry(1114361)],
  ds:['审核词条','中国医药信息查询平台 · 丹参',entry(300337)],
  ds2:['药监科普','海南省药物警戒中心 · 丹参','https://amr.hainan.gov.cn/himpa/adr/kpxc/202503/t20250325_3838587.html'],
  ww:['审核词条','中国医药信息查询平台 · 五味子',entry(304474)],
  ww2:['地方标准','重庆市中药饮片炮制规范及标准 · 五味子','https://yaojianju.cq.gov.cn/zwgk_n2104/zfxxgkml/zcwjn2104/qtwjn2104/202204/P020220424552289378125.pdf#page=342'],
  fu:['审核词条','中国医药信息查询平台 · 生附子',entry(1155794)],
  risk:['监管提示','香港卫生署 · 含乌头类生物碱的中药材','https://www.cmro.gov.hk/html/gb/useful_information/public_health/exhibit_boards/The_Safe_Use_of_Chinese_Medicines_Containing_Aconitum_Alkaloids.html'],
  soy:['审核词条','中国医药信息查询平台 · 淡豆豉',entry(300353)],
  theory:['医院科普','天河区中医医院 · 四气、五味与归经','https://zxyy.thnet.gov.cn/thqzyy/zyzs/201410/658b08da6935443795a92a3deac0c219.shtml']
};
// Support is limited to the linked text. No record supplies simulated coefficients.
export const support={
  onion:'葱的植物来源与学名。',
  con:'葱白的性味、归经与解表用途。',
  cb:'葱白条所指的白部、性味、入经及上达、外散记载。',
  shape:'葱的层理与中空形态，以及古人由形论势的说法。',
  root:'葱条中对茎、叶和须的分别论述。',
  raw:'转引生葱与熟葱的性质差别，未细分部位。',
  yin:'葱白作药引时的发散含义，未指定心腔。',
  xu:'葱须的取用部位、性味、归经及传统作用。',
  jg:'桔梗的基原、根部性状、性味归经及功效。',
  jg2:'桔梗上行及引经的传统说法，需结合配伍。',
  nx:'牛膝总条兼述川牛膝。这里只摘怀牛膝与生品、酒炙品差别，总条信息另标。',
  nx2:'牛膝的植物基原及所引古籍中下行的对象。',
  hq:'黄芪的基原、性状及生品与蜜炙品的差别。',
  ds:'丹参根及根茎的基原、性味、归经与传统功效。',
  ds2:'丹参及相关制剂的安全风险提示。',
  ww:'五味子的基原、性味、归经及收敛固涩记载。',
  ww2:'五味子的来源、药用部位和饮片标准，未证明能包裹另一味药。',
  fu:'生附子的基原、性味、归经和毒性标注。',
  risk:'含乌头类生物碱药材的中毒风险。',
  soy:'淡豆豉的原料、发酵加工、性味、归经及传统用途。',
  theory:'四气、五味与归经的术语解释。'
};
// Each row is a distinct material. Missing fields stay missing instead of inheriting the parent entry.
export const herbs=[
  {id:'white',family:'葱',name:'葱白',part:'近根白色部分',process:'生用',form:'白部层层包合，绿叶呈管状。纵向生长是形态观察。',nature:'温',taste:'辛',meridian:'肺、胃',trend:'升浮上达，兼向表发散',guide:'药引资料记发散祛邪。尚无把同用药引到某一心腔的依据。',focus:'传统侧重解表、散寒、通阳。',note:'《本草便读》明确记述上达。《本草乘雅半偈》结合层理与中空形态谈上达、横展。向上和向外可并存。',axes:['up','out','upOut'],refs:['con','cb','yin','shape','root','raw']},
  {id:'heated',family:'葱',name:'葱 · 熟用',part:'古籍泛指葱，未限定白部',process:'熟用',form:'熟用记载未区分葱白、葱叶及葱须。',nature:'温',taste:'甘',focus:'古籍将生用的辛散与熟用的甘温并列。',note:'这是生熟对照，未指定标准炮制工艺。不能把生葱白的升散方向直接复制到熟品。',refs:['raw']},
  {id:'leaf',family:'葱',name:'葱叶',part:'绿色叶片',process:'原文未限定',form:'管状、中空，向上伸展。',focus:'《本经逢原》侧重描述散血气。',note:'生长方向与药势方向分开。未根据叶片朝向补写归经或引力。',refs:['root','shape']},
  {id:'roots',family:'葱',name:'葱须',part:'根须',process:'原文未限定',form:'根部细须，区别于近根白部。',nature:'温',taste:'辛',meridian:'肺、胃',focus:'古籍论行经络，机构科普介绍透表散邪。',note:'根的生长方向不能单独确定药势。未在本条录入向下引导。',refs:['root','xu']},
  {id:'platy',family:'桔梗',name:'桔梗',part:'根',process:'普通饮片',form:'切片放射纹理可见。',odor:'气微',nature:'平',taste:'苦、辛',meridian:'肺',trend:'上行，须结合配伍',guide:'古籍有肺部引经的说法，亦有载药上行的记载。',focus:'传统侧重宣肺、利咽、祛痰。',note:'根也可以有上行的记载。不能用“根向下”推演所有药物。',axes:['up'],refs:['jg','jg2']},
  {id:'nx',family:'牛膝',name:'生牛膝',part:'根',process:'生品',form:'根细长、近圆柱状。',odor:'气微',nature:'平',taste:'苦、甘、酸',meridian:'肝、肾',tox:'牛膝总条传统标注无毒',trend:'引血下行',guide:'南京中医药大学所引古籍另有引诸药下行的表述。',focus:'生品侧重逐瘀、通经和下行。',note:'引血下行与引药下行的对象不同，分别保留原义。',axes:['down'],refs:['nx','nx2']},
  {id:'wineNx',family:'牛膝',name:'酒牛膝',part:'根',process:'酒炙',form:'表面黄色，可见焦斑。',odor:'略带酒香',nature:'平（总条）',taste:'苦、甘、酸（总条）',meridian:'肝、肾（总条）',focus:'酒炙后，资料更强调活血、补肝肾和强筋骨。',note:'总条的性味只作背景。没有给酒炙品预设与生品相同的引力。',refs:['nx']},
  {id:'hq',family:'黄芪',name:'生黄芪',part:'根',process:'生品',form:'切片内部呈淡黄色，有放射纹理。',odor:'气微',nature:'微温',taste:'甘',meridian:'脾、肺',focus:'生品偏于固表和利水。',note:'补气升阳属于功效描述，不能自动换算为引其他药上行。',refs:['hq']},
  {id:'mhq',family:'黄芪',name:'蜜黄芪',part:'根',process:'蜜炙',form:'色深黄，略有黏性。',odor:'带蜜香',nature:'温（炮制品比较）',taste:'甘',meridian:'脾、肺',focus:'蜜炙品偏于补益中气。',note:'同一原药，来源分别说明生品和蜜炙品的侧重，没有量化引导强度。',refs:['hq']},
  {id:'schisandra',family:'五味子',name:'五味子',part:'成熟果实',process:'普通品',nature:'温',taste:'酸、甘',meridian:'肺、心、肾',astringency:'收敛固涩。是否能包裹其他物质待验证。',focus:'传统记载收敛固涩、益气生津。',note:'收敛是传统功效。让另一种物质被包裹、延缓释放，是本项目另设的假设，尚无此处所需的直接测量。',refs:['ww','ww2']},
  {id:'ds',family:'丹参',name:'丹参',part:'根及根茎',process:'普通品',nature:'微寒',taste:'苦',meridian:'心、肝',tox:'传统标注无毒',caution:'另有出血风险提示',focus:'传统侧重活血祛瘀。',note:'归心经不指定左心室或心肌。下方研究使用制剂或复方，结果不能归给单味丹参。',refs:['ds','ds2']},
  {id:'soy',family:'淡豆豉',name:'淡豆豉',part:'大豆成熟种子',process:'发酵加工',form:'扁椭圆形。',odor:'具香气',nature:'凉',taste:'苦、辛',meridian:'肺、胃',focus:'传统侧重解表、除烦。',note:'记录的是发酵后的成品，不能用未发酵大豆的属性替代。',refs:['soy']},
  {id:'fu',family:'附子',name:'生附子',part:'乌头子根',process:'生品',nature:'大热',taste:'辛',meridian:'通行十二经（该词条）',tox:'有毒',caution:'可引发严重中毒，勿自行使用',risk:true,focus:'仅作毒性辨识示例。',note:'不同加工品需单独查证。此条不提供引力、配伍和剂量模拟。',refs:['fu','risk']}
];
// Regions below are measured endpoints, never targets or rankings of individual medicines.
export const studies=[
  {id:'perfusion',title:'丹参多酚酸盐制剂 · 心肌灌注',kind:'制剂',parts:['MYO','LV'],design:'536 人随机双盲安慰剂对照研究 · 急性 ST 段抬高型心肌梗死介入治疗场景',result:'研究报告心肌灌注改善。两组左室射血分数未见显著差异，估算梗死面积差异也未达到统计学显著。',limit:'灌注与泵血功能是不同指标。没有定位到某个网格点，也不能替代饮片研究。',url:'https://pubmed.ncbi.nlm.nih.gov/33241034/'},
  {id:'rhythm',title:'稳心颗粒联合方案 · 心房与心室内径',kind:'联合干预',parts:['LA','LV'],design:'41 人分三组随机研究 · 持续性房颤复律后，观察 6 个月',result:'研究报告联合用药组左房内径减小幅度大于双药组。该组左室内径较自身基线减小。',limit:'样本小，左室为组内前后比较。不能据此断定由某味药单独造成，更未验证局部形态修复。',url:'https://pubmed.ncbi.nlm.nih.gov/16983923/'},
  {id:'quest',title:'芪苈强心胶囊 · 心衰临床结局',kind:'复方',parts:['GLOBAL'],design:'多中心随机双盲安慰剂对照研究 · 射血分数降低的心衰，均在标准治疗基础上',result:'中位随访 18.3 个月，首次心衰住院或心血管死亡的复合终点发生率为复方组 25.02%、安慰剂组 30.03%。',limit:'整方层面的临床结局。不能拆分成黄芪、丹参等单味的效果，不能指定为某一心腔修复。',url:'https://pmc.ncbi.nlm.nih.gov/articles/PMC11333273/'}
];
export const botany={
  '葱':'葱 · Allium fistulosum',
  '桔梗':'桔梗 · Platycodon grandiflorus',
  '牛膝':'此处限怀牛膝 · Achyranthes bidentata。所引总条也涉及川牛膝，两者不合并建模。',
  '黄芪':'蒙古黄芪或膜荚黄芪 · Astragalus membranaceus var. mongholicus / A. membranaceus',
  '五味子':'五味子 · Schisandra chinensis',
  '丹参':'丹参 · Salvia miltiorrhiza',
  '淡豆豉':'大豆 · Glycine max',
  '附子':'乌头 · Aconitum carmichaeli'
};
for(const h of herbs)if(h.family==='葱')h.refs.push('onion');
