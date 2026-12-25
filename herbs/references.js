// Implementation scope, distinct from direct clinical evidence.
export const works=[
  ['环境与策略','Nature · DreamerV3','s41586-025-08744-2',[['DreamerV3','danijar/dreamerv3']],'参考观测与想象轨迹分开的设计。使用自写 GRU 和单步策略梯度，没有运行完整 DreamerV3。'],
  ['人体与器官','Nature Computational Science · 全身代谢','s43588-021-00074-3',[['dWBM','ThieleLab/dwbm']],'从 oneTimeStepConstraints.m 读取器官名，匹配五个组织。未运行全身代谢求解器。'],
  ['心脏空间','Nature · 人心脏空间多组学','s41586-023-06311-1',[['心脏图谱','Teichlab/HCA_Heart_ver2'],['Drug2Cell','Teichlab/drug2cell']],'心房肌、心室肌的表达比例作为对应心腔的特征，字典中匹配到的靶点作为干预特征。没有逐点细胞配准。'],
  ['全心功能','npj Digital Medicine · 四腔心脏机电模拟','s41746-024-01084-x',[['cardioEM-4CH','MatteoSalvador/cardioEM-4CH']],'加载原作者权重，移植数值推演，复算 5 个测试案例。沿用上游全数据归一化范围。'],
  ['个体电生理','Nature Cardiovascular Research · 心脏数字孪生','s44161-025-00650-0',[['双室网格','cdttk/biv-volumetric-meshing'],['参数拟合','cdttk/EPfitting_GPE']],'参考 Matérn 3/2 高斯过程，用独立试验数据拟合 QT 变化。未运行全套双室电生理求解。'],
  ['物质转移','Scientific Reports · 抗体药代动力学','s41598-022-09846-x',[['CSP_PK_IgG','patsatzisdim/CSP_PK_IgG']],'仅供比较多尺度转移。抗体参数不能套用于中药。']
];
export function researchTable(){
  const a=(url,label)=>'<a target="_blank" rel="noopener noreferrer" href="'+url+'">'+label+' ↗</a>';
  return works.map(([layer,title,doi,repos,note])=>'<tr><td>'+layer+'</td><td>'+a('https://www.nature.com/articles/'+doi,title)+'</td><td>'+
    repos.map(([name,path])=>a('https://github.com/'+path,name)).join('<br>')+'</td><td>'+note+'</td></tr>').join('');
}
