import { Language, ToolType } from './types';

export interface TranslationBundle {
  // Topbar
  molNamePlaceholder: string;
  undo: string;
  redo: string;
  rotateSelectionTitle: string;
  rotateAllTitle: string;
  rotateCcwSelection: string;
  rotateCcwAll: string;
  rotateCwSelection: string;
  rotateCwAll: string;
  flipHorizontalTitle: string;
  flipVerticalTitle: string;
  clean2D: string;
  clean2DSelectionTitle: string;
  clean2DMultiTitle: string;
  clean2DSingleTitle: string;
  zoomOut: string;
  zoomIn: string;
  scaleDownSelection: string;
  scaleUpSelection: string;
  fitToView: string;
  cpkMode: string;
  bwMode: string;
  cpkToggleTitle: string;
  colorBtn: string;
  colorTitle: string;
  colorTitleDisabled: string;
  colorPickerHeader: string;
  colorCustomLabel: string;
  colorReset: string;
  rsToggleTitle: string;
  chiralStarToggleTitle: string;
  examples: string;
  copy: string;
  copyTitle: string;
  copyPngTitle: string;
  copyPngSub: string;
  copyMolTitle: string;
  copyMolSub: string;
  copySmilesTitle: string;
  copySmilesSub: string;
  importBtn: string;
  importTitle: string;
  shareTitle: string;
  exportBtn: string;
  applyToHost: string;
  applyToHostTitle: string;
  clearCanvasTitle: string;
  langToggleTitle: string;

  // Left toolbar sections & flyouts
  sectionEdit: string;
  sectionDraw: string;
  sectionReaction: string;
  paletteExpandTitle: string;
  paletteCollapseTitle: string;
  paletteExpandShort: string;
  paletteCollapseShort: string;
  paletteCollapseSectionTitle: string;
  flyoutEdit: string;
  flyoutEditHeader: string;
  flyoutEditTitle: string;
  editPick: string;
  editSelect: string;
  editLasso: string;
  editErase: string;
  editText: string;
  flyoutArrows: string;
  flyoutArrowsHeader: string;
  flyoutArrowsTitle: string;
  arrowStraight: string;
  arrowStraightHalf: string;
  arrowDashed: string;
  arrowDashedHalf: string;
  arrowCurved: string;
  arrowCurvedHalf: string;
  toolSelectTitle: string;
  toolLassoTitle: string;
  toolEraseTitle: string;
  toolTextTitle: string;
  toolArrowTitle: string;
  toolPlusTitle: string;
  flyoutBonds: string;
  flyoutBondsHeader: string;
  flyoutBondsTitle: string;
  flyoutSymbols: string;
  flyoutSymbolsHeader: string;
  flyoutSymbolsTitle: string;
  flyoutAtoms: string;
  flyoutAtomsHeader: string;
  flyoutAtomsTitle: string;
  periodicTableBtn: string;
  flyoutGroups: string;
  flyoutGroupsHeader: string;
  flyoutGroupsTitle: string;
  flyoutRings: string;
  flyoutRingsHeader: string;
  flyoutRingsTitle: string;
  flyoutScaffolds: string;
  flyoutScaffoldsHeader: string;
  flyoutScaffoldsTitle: string;
  dragAndReleaseHint: string;
  expandAllGroups: string;
  expandAllGroupsTitle: string;

  // Individual bond / symbol item labels
  bondSingle: string;
  bondDouble: string;
  bondTriple: string;
  bondChain: string;
  bondWedge: string;
  bondDash: string;
  symPlus: string;
  symMinus: string;
  symCirclePlus: string;
  symCircleMinus: string;
  symRadical: string;
  symChiral: string;

  // Status bar & Canvas
  statusShortcutRight: string;
  rotateHandleTooltip: string;
  curveHandleTooltip: string;
  resizeHandleTooltip: string;
  emptyHintTitle: string;
  emptyHintSub: string;
  inlineTextHint: string;
  fmtSizeDown: string;
  fmtSizeUp: string;
  fmtBold: string;
  fmtItalic: string;
  fmtSup: string;
  fmtSub: string;
  fmtFormula: string;
  rsShowBtn: string;
  rsShowingBtn: string;
  ezShowBtn: string;
  ezToggleTitle: string;
  stereoCenterLabel: string;
  editorAtomFormulaTitle: string;
  editorArrowTitle: string;
  editorTextTitle: string;
  editorEditTextTitle: string;
  editorAtomPlaceholder: string;
  editorArrowAbovePlaceholder: string;
  editorArrowBelowPlaceholder: string;
  editorTextPlaceholder: string;
  editorFormulaError: string;
  editorAddAsNote: string;
  cancel: string;
  apply: string;
  deleteText: string;

  // Tool hints
  toolHints: Record<ToolType, string>;

  // Properties Panel
  propsTitle: string;
  propsMultiTitle: (n: number) => string;
  propsShowDetails: string;
  propsHideDetails: string;
  molCardTitle: (idx: number) => string;
  molCardSelectTitle: string;
  ro5Pass: string;
  ro5Violations: (n: number) => string;
  ro5TooltipViolations: (n: number) => string;
  ro5TooltipAllPass: string;
  ro5Exceeds: (limit: string) => string;
  ro5ClickHint: string;
  ro5DetailTitle: string;
  ro5LabelMw: string;
  ro5LabelClogp: string;
  ro5LabelHbd: string;
  ro5LabelHba: string;
  mwLabel: string;
  exactMassLabel: string;
  chiralCenterCount: (n: number) => string;
  chiralCountBadge: (n: number) => string;
  chiralShowBtn: string;
  chiralShowingBtn: string;
  chiralToggleTooltip: string;
  statHeavy: string;
  statBonds: string;
  statRings: string;
  copyShort: string;
  copiedShort: string;
  iupacLookupBtn: string;
  iupacManualHint: string;
  iupacSearchCas: string;
  iupacSearching: string;
  iupacGenerating: string;
  iupacLocalTag: string;
  iupacCannotGenerate: string;
  iupacEmptyPlaceholder: string;
  casNoMatch: string;
  casResultLabel: string;
  casCopyTitle: string;
  casPubchemTitle: string;
  privacyNoticeTitle: string;
  privacyNoticeDesc: string;
  privacyNoticeExternalNote: string;
  valenceWarningTitle: (n: number) => string;
  stereoChipTitle: string;

  // Feedback / Bug Report Modal
  feedbackBtn: string;
  feedbackTitle: string;
  feedbackModalTitle: string;
  feedbackModalSubtitle: string;
  feedbackCatBug: string;
  feedbackCatFeature: string;
  feedbackCatUx: string;
  feedbackSummaryLabel: string;
  feedbackSummaryPlaceholder: string;
  feedbackDescLabel: string;
  feedbackDescPlaceholder: string;
  feedbackIncludeSmiles: string;
  feedbackIncludeSmilesWarn: string;
  feedbackEnvLabel: string;
  feedbackSubmitGithub: string;
  feedbackCopyReport: string;
  feedbackCopied: string;
  feedbackOpenSourceNote: string;

  // Import / Export Modals
  importModalTitle: string;
  importPreviewTitle: string;
  importConfirmPrompt: string;
  yesBtn: string;
  noBtn: string;
  importTabPubchem: string;
  importTabSmiles: string;
  importTabMol: string;
  importTabFile: string;
  importPubchemLabel: string;
  importPubchemPlaceholder: string;
  importPopular: string;
  importSearching: string;
  importSearchAndLoad: string;
  importSmilesLabel: string;
  importSmilesPlaceholder: string;
  importQuickTest: string;
  importLoadBtn: string;
  importMolLabel: string;
  importMolPlaceholder: string;
  importFileTitle: string;
  importFileDesc: string;
  exportModalTitle: string;
  exportCopyText: string;
  exportCopiedClipboard: string;
  exportDownloadExt: (ext: string) => string;
  exportSendHost: string;
  exportImageTitle: string;
  exportTransparentBg: string;
  exportSvgBtn: string;
  exportPngBtn: string;

  // Toasts
  toastLoaded: (name: string) => string;
  toastAdded: (name: string) => string;
  toastLoadedMol: string;
  toastLoadedJson: string;
  toastSentHost: string;
  toastShareCopied: string;
  toastShareFailed: string;
  toastPngCopied: string;
  toastPngFailed: string;
  toastPngUnsupported: string;
  toastMolCopied: (count: number) => string;
  toastSmilesCopied: string;
  toastPastedInternal: string;
  toastPastedSmartImage: (atoms: number) => string;
  toastPastedSmartSvg: string;
  toastPastedCdxml: string;
  toastPastedMol: string;
  toastPastedSmiles: string;
  toastPastedCdxHint: string;
  toastImageNoMetadataHint: string;
  dropOverlayTitle: string;
  dropOverlaySub: string;
  toastCleaned: string;
  toastCleanFailed: string;
  toastExpandedGroups: string;
  toastColorApplied: string;
  toastColorReset: string;
}

export const I18N: Record<Language, TranslationBundle> = {
  ko: {
    molNamePlaceholder: '분자 이름...',
    undo: '실행 취소 (Ctrl+Z)',
    redo: '다시 실행 (Ctrl+Y)',
    rotateSelectionTitle: '선택 영역 회전/반전',
    rotateAllTitle: '전체 구조 회전/반전',
    rotateCcwSelection: '선택 영역 반시계 30° 회전',
    rotateCcwAll: '전체 반시계 30° 회전',
    rotateCwSelection: '선택 영역 시계 30° 회전',
    rotateCwAll: '전체 시계 30° 회전',
    flipHorizontalTitle: '좌우 반전 (Wedge↔Dash 입체 자동 보정)',
    flipVerticalTitle: '상하 반전 (Wedge↔Dash 입체 자동 보정)',
    clean2D: '구조 정리',
    clean2DSelectionTitle: '선택 영역의 2D 구조 정리',
    clean2DMultiTitle: '각 분자를 개별적으로 제자리에서 2D 구조 정리',
    clean2DSingleTitle: '2D 구조 정리',
    zoomOut: '축소',
    zoomIn: '확대',
    scaleDownSelection: '선택한 오브젝트 축소',
    scaleUpSelection: '선택한 오브젝트 확대',
    fitToView: '화면에 맞추기',
    cpkMode: 'CPK',
    bwMode: '흑백',
    cpkToggleTitle: 'CPK 원소 색상 / 흑백 논문 모드 전환',
    colorBtn: '색상',
    colorTitle: '선택한 원자·결합·주석 색상 변경',
    colorTitleDisabled: '색상을 변경할 오브젝트를 먼저 선택하세요',
    colorPickerHeader: '선택 영역 색상',
    colorCustomLabel: '사용자 지정',
    colorReset: '기본색 복원',
    rsToggleTitle: '이 분자의 (R)/(S) 입체 표기 표시 토글',
    chiralStarToggleTitle: 'Chiral Center 별표(*) 표시 토글',
    examples: '예시 ▾',
    copy: '복사 ▾',
    copyTitle: '스마트 이미지(PPT · 재편집 겸용) 또는 ChemDraw MOL 복사',
    copyPngTitle: '스마트 이미지 복사 (PPT · ChemSketch 겸용)',
    copyPngSub: '구조 데이터 내장 투명 PNG (PPT 붙여넣기 + 재복사·재편집 지원)',
    copyMolTitle: 'ChemDraw 구조 복사 (MOL)',
    copyMolSub: 'MDL V2000 MOL 텍스트 (ChemDraw 붙여넣기용)',
    copySmilesTitle: 'SMILES 복사',
    copySmilesSub: '입체화학 포함 Isomeric SMILES',
    importBtn: '불러오기',
    importTitle: '이름/CAS 검색, SMILES, MOL/SDF 불러오기',
    shareTitle: '현재 구조 공유 링크 복사',
    exportBtn: '내보내기',
    applyToHost: 'DockStudio 적용',
    applyToHostTitle: '현재 구조를 DockStudio로 전달',
    clearCanvasTitle: '캔버스 비우기',
    langToggleTitle: '한국어 / English 언어 전환',

    sectionEdit: '편집',
    sectionDraw: '그리기',
    sectionReaction: '반응',
    paletteExpandTitle: '모든 도구 카테고리를 왼쪽 사이드바에 펼치기',
    paletteCollapseTitle: '모든 도구 카테고리를 플라이아웃 형식으로 접기',
    paletteExpandShort: '전체 펼치기',
    paletteCollapseShort: '전체 접기',
    paletteCollapseSectionTitle: '클릭하여 이 카테고리 접기',
    flyoutEdit: '편집',
    flyoutEditHeader: '편집 도구 (Edit)',
    flyoutEditTitle: '편집 — 커서를 올리면 플라이아웃, 클릭하면 이 항목 펼치기',
    editPick: '개별 선택 (A)',
    editSelect: '사각 선택 (V)',
    editLasso: '자유형 선택 (Q)',
    editErase: '지우개 (E)',
    editText: '텍스트 (T)',
    flyoutArrows: '화살표',
    flyoutArrowsHeader: '화살표 (Arrows)',
    flyoutArrowsTitle: '화살표 — 커서를 올리면 플라이아웃, 클릭하면 이 항목 펼치기',
    arrowStraight: '직선 화살표',
    arrowStraightHalf: '직선 반화살표',
    arrowDashed: '점선 화살표',
    arrowDashedHalf: '점선 반화살표',
    arrowCurved: '곡선 화살표',
    arrowCurvedHalf: '곡선 반화살표',
    toolSelectTitle: '사각 선택 / 이동 / 회전 (V · Shift+드래그로 추가·해제)',
    toolLassoTitle: '자유형 선택 / Lasso (Q · Shift+드래그로 추가·해제)',
    toolEraseTitle: '지우개 — 클릭 또는 드래그 삭제 (E / 우클릭 토글)',
    toolTextTitle: '텍스트 / 화학식 입력·수정 (T)',
    toolArrowTitle: '화살표 — 드래그 배치, 선택 시 크기·곡률 조절 가능',
    toolPlusTitle: '반응 플러스 (+)',
    flyoutBonds: '결합',
    flyoutBondsHeader: '결합 도구 (Bonds)',
    flyoutBondsTitle: '결합 — 커서를 올리면 플라이아웃, 클릭하면 이 항목 펼치기',
    flyoutSymbols: '부호',
    flyoutSymbolsHeader: '부호 / 전하 / 라디칼',
    flyoutSymbolsTitle: '부호 — 커서를 올리면 플라이아웃, 클릭하면 이 항목 펼치기',
    flyoutAtoms: '원자',
    flyoutAtomsHeader: '주기율표 (Periodic Table · 118 원소)',
    flyoutAtomsTitle: '원자 — 커서를 올리면 주기율표(118 원소), 클릭하면 빠른 원소 펼치기',
    periodicTableBtn: '주기율표 (118)',
    flyoutGroups: '작용기',
    flyoutGroupsHeader: '작용기 (Functional Groups)',
    flyoutGroupsTitle: '작용기 — 커서를 올리면 플라이아웃, 클릭하면 이 항목 펼치기',
    flyoutRings: '고리',
    flyoutRingsHeader: '고리 구조 (Rings)',
    flyoutRingsTitle: '고리 — 커서를 올리면 플라이아웃, 클릭하면 이 항목 펼치기',
    flyoutScaffolds: '스캐폴드',
    flyoutScaffoldsHeader: '헤테로고리 스캐폴드 (MedChem)',
    flyoutScaffoldsTitle: '스캐폴드 — 커서를 올리면 플라이아웃, 클릭하면 이 항목 펼치기',
    dragAndReleaseHint: '클릭하여 선택',
    expandAllGroups: '구조 펼치기',
    expandAllGroupsTitle: '캔버스의 모든 작용기 약어를 개별 원자로 펼치기',

    bondSingle: '단일 결합 (1)',
    bondDouble: '이중 결합 (2)',
    bondTriple: '삼중 결합 (3)',
    bondChain: '탄소 사슬 (K)',
    bondWedge: 'Wedge (W)',
    bondDash: 'Dash (D)',
    symPlus: '양전하 (+)',
    symMinus: '음전하 (−)',
    symCirclePlus: '원형 양전하 (⊕)',
    symCircleMinus: '원형 음전하 (⊖)',
    symRadical: '라디칼 (•)',
    symChiral: '카이랄 표시 (*)',

    statusShortcutRight: '우클릭: 지우개↔이전 도구 · Shift+드래그: 선택 추가/해제 · Ctrl+C/V',
    rotateHandleTooltip: '드래그하여 선택 영역 회전 (Shift: 15° 스냅)',
    curveHandleTooltip: '드래그하여 화살표 곡률 조절',
    resizeHandleTooltip: '드래그하여 선택 영역 크기 조절 (Shift: 비율 유지)',
    emptyHintTitle: '캔버스를 클릭하거나 드래그하여 구조를 그리세요',
    emptyHintSub: '결합선·고리 클릭 후 드래그로 각도 조절 · 우클릭: 지우개↔이전 도구 · 지우개 드래그 연속 삭제',
    inlineTextHint: 'Enter: 줄바꿈 · Esc / 바깥 클릭: 완료',
    fmtSizeDown: '글자 크기 작게',
    fmtSizeUp: '글자 크기 크게',
    fmtBold: '굵게 (Ctrl+B)',
    fmtItalic: '기울임 (Ctrl+I)',
    fmtSup: '윗첨자 (Xʸ)',
    fmtSub: '아랫첨자 (Xᵧ)',
    fmtFormula: '화학식 자동 서식 (숫자→아랫첨자, +/-/• 기호→윗첨자)',
    rsShowBtn: 'R/S',
    rsShowingBtn: 'R/S',
    ezShowBtn: 'E/Z',
    ezToggleTitle: '이 분자의 (E)/(Z) 이성질체 표기 표시 토글',
    stereoCenterLabel: '입체 표기',
    editorAtomFormulaTitle: '화학식 / 작용기 입력',
    editorArrowTitle: '반응 조건 편집 (화살표 위/아래)',
    editorTextTitle: '텍스트 주석 입력',
    editorEditTextTitle: '텍스트 주석 수정',
    editorAtomPlaceholder: '예: OMe, NH2, COOH, Cl, Et, Ph',
    editorArrowAbovePlaceholder: '위쪽 조건 (예: Pd/C, H₂)',
    editorArrowBelowPlaceholder: '아래쪽 조건 (예: EtOH, rt, 2h)',
    editorTextPlaceholder: '텍스트 입력',
    editorFormulaError: '인식되지 않는 화학식입니다 (예: OMe, NH2, COOH, Cl, Et, Ph)',
    editorAddAsNote: '주석으로 추가',
    cancel: '취소',
    apply: '적용',
    deleteText: '삭제',

    toolHints: {
      pick: '개별 선택: 개체 클릭 선택/이동 · 빈 공간 드래그로 화면 이동 · 빈 공간 더블클릭으로 텍스트 입력',
      select: '사각 선택: 영역 드래그 선택 · 빈 공간 더블클릭으로 텍스트 입력 · Shift+드래그로 추가/해제',
      lasso: '자유형 선택(Lasso): 자유롭게 그려 선택 · 빈 공간 더블클릭으로 텍스트 입력 · Shift+드래그로 추가/해제',
      erase: '지우개: 클릭 또는 드래그하며 지나가는 원소·결합·작용기 연속 삭제 (우클릭: 이전 도구 복귀)',
      'bond-single': '단일 결합: 클릭 시 120° 연장(삼중결합 끝은 180° 직선), 우클릭 시 지우개 전환',
      'bond-double': '이중 결합: 인접 결합과 끊김 없이 이어지는 이중 결합 생성/토글',
      'bond-triple': '삼중 결합: 단일결합 끝에서 180° 직선 연장, 말단 결합 클릭 시 직선 삼중결합 변환',
      'bond-wedge': '쐐기(Wedge) 입체 결합: 앞쪽 입체 결합 지정 (재클릭 시 방향 반전, R/S 자동 계산)',
      'bond-dash': '점선(Dash) 입체 결합: 뒤쪽 입체 결합 지정 (재클릭 시 방향 반전, R/S 자동 계산)',
      chain: '탄소 사슬 도구: 드래그하여 원하는 길이의 지그재그 알킬 사슬을 한 번에 그립니다',
      atom: '원자 배치: 클릭/호버+키보드로 치환 (숨겨진 탄소에 C를 한 번 더 입력하면 C/CH₃ 표기 토글)',
      group: '작용기 배치: 원자를 클릭해 작용기 치환 (결합수에 따라 NH₂→NH, OH→O 등 자동 조정)',
      ring: '고리/스캐폴드: 클릭 후 드래그하여 각도 조절(Shift: 자유각) · 결합선 위 드래그 시 축합 방향 전환',
      'charge-plus': '양전하(+): 원자를 클릭해 형식 전하 +1 증가 (암묵적 수소 자동 재계산)',
      'charge-minus': '음전하(−): 원자를 클릭해 형식 전하 −1 감소 (암묵적 수소 자동 재계산)',
      'charge-circle-plus': '원형 양전하(⊕): 원자를 클릭해 동그라미 + 전하 표기 및 형식 전하 +1 증가',
      'charge-circle-minus': '원형 음전하(⊖): 원자를 클릭해 동그라미 − 전하 표기 및 형식 전하 −1 감소',
      radical: '라디칼(•): 원자를 클릭해 홀전자 라디칼(•) 표시 토글 (암묵적 수소 자동 조정)',
      'chiral-mark': '카이랄 센터 표시(*): 원자를 클릭해 별표(*) 마크를 수동으로 추가/제거합니다',
      arrow: '반응 화살표(→): 드래그로 배치 · 곡선 화살표는 중간 조절 버튼 드래그로 곡률 조절 · 더블클릭으로 조건 입력',
      plus: '반응 플러스(+): 클릭하여 반응물·생성물 사이에 + 기호 배치',
      text: '텍스트/화학식: 기존 텍스트 클릭 시 바로 수정 · 원자 클릭 시 화학식(OMe 등) 입력 · 빈 공간 클릭 시 새 주석',
    },

    propsTitle: '분자 특성 (Properties)',
    propsMultiTitle: (n) => `분자 특성 (총 ${n}개 분자)`,
    propsShowDetails: '상세 특성 펼치기',
    propsHideDetails: '상세 특성 접기',
    molCardTitle: (idx) => `분자 #${idx}`,
    molCardSelectTitle: '클릭하여 캔버스에서 이 분자 선택',
    ro5Pass: 'Ro5: Pass',
    ro5Violations: (n) => `Ro5: ${n} 위반`,
    ro5TooltipViolations: (n) => `Lipinski Ro5 위반 항목 (${n}개)`,
    ro5TooltipAllPass: 'Lipinski Rule of 5 모두 통과',
    ro5Exceeds: (limit) => `(기준 ${limit} 초과)`,
    ro5ClickHint: '클릭하면 항목별 Pass/Fail 상세 표시',
    ro5DetailTitle: 'Lipinski Rule of 5 항목별 판정',
    ro5LabelMw: '분자량 (MW)',
    ro5LabelClogp: '지용성 (cLogP)',
    ro5LabelHbd: '수소결합 주개 (HBD)',
    ro5LabelHba: '수소결합 받개 (HBA)',
    mwLabel: '분자량 (MW)',
    exactMassLabel: '정확 질량 (Exact)',
    chiralCenterCount: (n) => `Chiral Center ${n}개`,
    chiralCountBadge: (n) => `${n}개`,
    chiralShowBtn: '*',
    chiralShowingBtn: '*',
    chiralToggleTooltip: '이 분자의 Chiral Center 옆에 별표(*) 표시 토글',
    statHeavy: 'Heavy',
    statBonds: '결합',
    statRings: '고리',
    copyShort: '복사',
    copiedShort: '복사됨',
    iupacLookupBtn: 'IUPAC / CAS',
    iupacManualHint: '버튼 클릭 시에만 외부 API(PubChem/CACTUS)로 조회합니다.',
    iupacSearchCas: 'CAS 검색',
    iupacSearching: '조회 중...',
    iupacGenerating: 'IUPAC 이름 조회 중...',
    iupacLocalTag: '로컬 추정',
    iupacCannotGenerate: 'IUPAC 이름을 조회할 수 없습니다.',
    iupacEmptyPlaceholder: '아래 버튼을 눌러 IUPAC 이름을 수동 조회하세요.',
    casNoMatch: '일치하는 CAS 번호를 찾지 못했습니다.',
    casResultLabel: 'CAS 번호 (PubChem)',
    casCopyTitle: 'CAS 번호 복사',
    casPubchemTitle: 'PubChem 페이지 열기',
    privacyNoticeTitle: '로컬 처리 · 구조는 서버로 전송되지 않음',
    privacyNoticeDesc:
      '모든 드로잉과 물성 계산은 브라우저 내부에서만 수행되며 서버로 자동 전송되지 않습니다.',
    privacyNoticeExternalNote:
      '※ IUPAC / CAS 조회 · PubChem 불러오기 버튼을 직접 클릭할 때만 외부 공개 API를 사용합니다.',
    valenceWarningTitle: (n) => `원자가 경고 (${n}건)`,
    stereoChipTitle: 'IUPAC CIP 입체 중심 / E·Z 이중결합',

    feedbackBtn: '피드백',
    feedbackTitle: '버그 제보 및 기능·사용성 피드백 보내기',
    feedbackModalTitle: '피드백 / 버그 제보',
    feedbackModalSubtitle:
      '불편한 점, 오류, 원하는 기능을 알려주시면 빠르게 반영하겠습니다.',
    feedbackCatBug: '버그 제보',
    feedbackCatFeature: '기능 제안',
    feedbackCatUx: '사용성 개선',
    feedbackSummaryLabel: '한 줄 요약',
    feedbackSummaryPlaceholder: '예: 이중결합 추가 후 구조 정리 시 고리 각도가 어긋남',
    feedbackDescLabel: '상세 내용 (재현 방법 / 기대 동작)',
    feedbackDescPlaceholder:
      '어떤 상황에서 문제가 발생했거나 어떤 기능이 있으면 좋을지 편하게 적어주세요...',
    feedbackIncludeSmiles: '현재 캔버스 구조(SMILES) 함께 첨부',
    feedbackIncludeSmilesWarn: '미공개·기밀 화합물인 경우 체크 해제 상태를 유지하세요.',
    feedbackEnvLabel: '자동 첨부되는 환경 정보 (구조 미포함)',
    feedbackSubmitGithub: 'GitHub Issue로 제보',
    feedbackCopyReport: '리포트 내용 복사',
    feedbackCopied: '리포트 복사됨!',
    feedbackOpenSourceNote: 'MIT License · OpenChemLib (BSD-3-Clause) · React / Lucide',

    importModalTitle: '구조 불러오기 (Import)',
    importPreviewTitle: '구조 미리보기',
    importConfirmPrompt: '해당 구조를 추가하겠습니까?',
    yesBtn: '예',
    noBtn: '아니오',
    importTabPubchem: '이름 / CAS 검색',
    importTabSmiles: 'SMILES 입력',
    importTabMol: 'MOL / SDF',
    importTabFile: '파일 업로드',
    importPubchemLabel: '화합물 영문명 또는 CAS 번호 (PubChem 실시간 조회)',
    importPubchemPlaceholder: '예: Oseltamivir, Indinavir, Penicillin G, 50-78-2',
    importPopular: '인기 검색:',
    importSearching: 'PubChem 검색 중...',
    importSearchAndLoad: '검색 후 불러오기',
    importSmilesLabel: 'SMILES 문자열 (입체화학 포함 자동 2D 좌표 배치)',
    importSmilesPlaceholder: '예: CC(=O)Oc1ccccc1C(=O)O',
    importQuickTest: '빠른 테스트:',
    importLoadBtn: '불러오기',
    importMolLabel: 'MDL MOLfile (V2000/V3000) 또는 SDF 텍스트',
    importMolPlaceholder: 'MOLfile 또는 SDF 블록을 붙여넣으세요...',
    importFileTitle: '파일 선택 (.png, .svg, .mol, .sdf, .smi, .json)',
    importFileDesc: 'ChemSketch 스마트 이미지(.png/.svg) 및 ChemDraw·RDKit·DockStudio 구조 파일을 불러옵니다.',
    exportModalTitle: '구조 내보내기 (Export)',
    exportCopyText: '텍스트 복사',
    exportCopiedClipboard: '클립보드 복사됨',
    exportDownloadExt: (ext) => `.${ext} 다운로드`,
    exportSendHost: 'DockStudio로 전송',
    exportImageTitle: '스마트 이미지 내보내기 (재편집 가능한 구조 데이터 내장)',
    exportTransparentBg: '투명 배경',
    exportSvgBtn: 'SVG 벡터',
    exportPngBtn: 'PNG 고해상도 (3x)',

    toastLoaded: (name) => `불러오기 완료 (${name})`,
    toastAdded: (name) => `구조를 추가했습니다 (${name})`,
    toastLoadedMol: 'MOL/SDF 구조 불러오기 완료',
    toastLoadedJson: 'ChemSketch JSON 불러오기 완료',
    toastSentHost: 'DockStudio / 호스트 앱으로 구조를 전송했습니다.',
    toastShareCopied: '공유 링크를 클립보드에 복사했습니다!',
    toastShareFailed: '링크 복사에 실패했습니다.',
    toastPngCopied: '스마트 이미지로 복사했습니다 (PPT 붙여넣기 · ChemSketch 재편집 겸용 / ChemDraw용 MOL은 Ctrl+Shift+C)',
    toastPngFailed: '이미지 복사에 실패했습니다. 브라우저 클립보드 권한을 확인해주세요.',
    toastPngUnsupported: '이 브라우저에서는 PNG 이미지 클립보드 복사를 지원하지 않습니다.',
    toastMolCopied: (count) => `${count}개 원자 MOL 복사됨 (ChemDraw 붙여넣기용 / PPT 스마트 이미지는 Ctrl+C)`,
    toastSmilesCopied: 'Isomeric SMILES를 복사했습니다.',
    toastPastedInternal: '구조를 붙여넣었습니다.',
    toastPastedSmartImage: (atoms) =>
      atoms > 0
        ? `스마트 이미지에서 원본 구조를 복원했습니다 (${atoms}개 원자)`
        : '스마트 이미지에서 원본 주석을 복원했습니다.',
    toastPastedSmartSvg: '스마트 SVG에서 원본 구조를 복원했습니다.',
    toastPastedCdxml: 'ChemDraw(CDXML) 구조를 붙여넣었습니다.',
    toastPastedMol: '외부 구조(MOL)를 붙여넣었습니다.',
    toastPastedSmiles: '외부 구조(SMILES)를 붙여넣었습니다.',
    toastPastedCdxHint:
      'ChemDraw 기본 복사(CDX)는 브라우저에서 읽을 수 없습니다. ChemDraw에서 [Copy As → SMILES / MOL Text] 후 붙여넣어 주세요.',
    toastImageNoMetadataHint:
      '이 이미지에는 내장 구조 데이터가 없습니다. PPT에서 크기를 줄인 경우 우클릭 [그림으로 저장] 후 캔버스로 드래그 앤 드롭하면 원본 구조를 복원할 수 있습니다.',
    dropOverlayTitle: '여기에 구조 파일을 놓으세요',
    dropOverlaySub: '스마트 PNG / SVG · MOL · SDF · JSON 지원',
    toastCleaned: '구조를 정리했습니다.',
    toastCleanFailed: '구조 정리에 실패했습니다. 구조를 확인해주세요.',
    toastExpandedGroups: '모든 작용기 약어를 개별 원자로 펼쳤습니다.',
    toastColorApplied: '선택한 영역의 색상을 변경했습니다.',
    toastColorReset: '선택한 영역을 기본 색상으로 복원했습니다.',
  },

  en: {
    molNamePlaceholder: 'Molecule name...',
    undo: 'Undo (Ctrl+Z)',
    redo: 'Redo (Ctrl+Y)',
    rotateSelectionTitle: 'Rotate / Flip Selection',
    rotateAllTitle: 'Rotate / Flip Structure',
    rotateCcwSelection: 'Rotate selection 30° CCW',
    rotateCcwAll: 'Rotate 30° CCW',
    rotateCwSelection: 'Rotate selection 30° CW',
    rotateCwAll: 'Rotate 30° CW',
    flipHorizontalTitle: 'Flip Horizontal (auto-inverts Wedge↔Dash)',
    flipVerticalTitle: 'Flip Vertical (auto-inverts Wedge↔Dash)',
    clean2D: 'Clean 2D',
    clean2DSelectionTitle: 'Clean 2D layout of selected region',
    clean2DMultiTitle: 'Clean each disconnected molecule in place',
    clean2DSingleTitle: 'Clean 2D structure layout',
    zoomOut: 'Zoom out',
    zoomIn: 'Zoom in',
    scaleDownSelection: 'Scale down selected objects',
    scaleUpSelection: 'Scale up selected objects',
    fitToView: 'Fit to screen',
    cpkMode: 'CPK',
    bwMode: 'B&W',
    cpkToggleTitle: 'Toggle CPK element colors / Monochrome publication mode',
    colorBtn: 'Color',
    colorTitle: 'Change color of selected objects',
    colorTitleDisabled: 'Select atoms, bonds, or annotations first to change color',
    colorPickerHeader: 'Selection Color',
    colorCustomLabel: 'Custom',
    colorReset: 'Reset Default',
    rsToggleTitle: 'Toggle (R)/(S) stereo labels for this molecule',
    chiralStarToggleTitle: 'Toggle Chiral Center asterisks (*)',
    examples: 'Examples ▾',
    copy: 'Copy ▾',
    copyTitle: 'Copy as Smart Image (PPT & re-editable) or ChemDraw MOL',
    copyPngTitle: 'Smart Image Copy (PPT & ChemSketch)',
    copyPngSub: 'Transparent PNG with embedded lossless structure (PPT Ctrl+V & round-trip)',
    copyMolTitle: 'Copy ChemDraw Structure (MOL)',
    copyMolSub: 'MDL V2000 MOL text (for pasting into ChemDraw)',
    copySmilesTitle: 'Copy SMILES',
    copySmilesSub: 'Isomeric SMILES with stereochemistry',
    importBtn: 'Import',
    importTitle: 'Search Name/CAS or import SMILES, MOL/SDF',
    shareTitle: 'Copy shareable structure URL',
    exportBtn: 'Export',
    applyToHost: 'Send to DockStudio',
    applyToHostTitle: 'Send current structure to DockStudio',
    clearCanvasTitle: 'Clear canvas',
    langToggleTitle: 'Switch language (Korean / English)',

    sectionEdit: 'Edit',
    sectionDraw: 'Draw',
    sectionReaction: 'React',
    paletteExpandTitle: 'Expand all tool categories inline on the sidebar',
    paletteCollapseTitle: 'Collapse all categories back to hover flyouts',
    paletteExpandShort: 'Expand All',
    paletteCollapseShort: 'Collapse All',
    paletteCollapseSectionTitle: 'Click to collapse this category',
    flyoutEdit: 'Edit',
    flyoutEditHeader: 'Edit Tools',
    flyoutEditTitle: 'Edit — hover for flyout, click to expand inline',
    editPick: 'Select Item (A)',
    editSelect: 'Box Select (V)',
    editLasso: 'Lasso (Q)',
    editErase: 'Eraser (E)',
    editText: 'Text (T)',
    flyoutArrows: 'Arrows',
    flyoutArrowsHeader: 'Reaction & Mechanism Arrows',
    flyoutArrowsTitle: 'Arrows — hover for flyout, click to expand inline',
    arrowStraight: 'Straight',
    arrowStraightHalf: 'Straight Half',
    arrowDashed: 'Dashed',
    arrowDashedHalf: 'Dashed Half',
    arrowCurved: 'Curved (2e⁻)',
    arrowCurvedHalf: 'Curved Half (1e⁻)',
    toolSelectTitle: 'Box Select / Move / Rotate (V · Shift+drag to add/toggle)',
    toolLassoTitle: 'Freehand Lasso Select (Q · Shift+drag to add/toggle)',
    toolEraseTitle: 'Eraser — click or drag to sweep-erase (E / Right-click)',
    toolTextTitle: 'Text / Formula Edit (T)',
    toolArrowTitle: 'Arrow — drag to place; select arrow to resize or bend curvature',
    toolPlusTitle: 'Reaction Plus (+)',
    flyoutBonds: 'Bonds',
    flyoutBondsHeader: 'Bond Tools',
    flyoutBondsTitle: 'Bonds — hover for flyout, click to expand inline',
    flyoutSymbols: 'Symbols',
    flyoutSymbolsHeader: 'Charges, Radicals & Marks',
    flyoutSymbolsTitle: 'Symbols — hover for flyout, click to expand inline',
    flyoutAtoms: 'Atoms',
    flyoutAtomsHeader: 'Periodic Table (All 118 Elements)',
    flyoutAtomsTitle: 'Atoms — hover for full Periodic Table, click to expand quick elements',
    periodicTableBtn: 'Periodic Table',
    flyoutGroups: 'Groups',
    flyoutGroupsHeader: 'Functional Groups',
    flyoutGroupsTitle: 'Functional Groups — hover for flyout, click to expand inline',
    flyoutRings: 'Rings',
    flyoutRingsHeader: 'Ring Templates',
    flyoutRingsTitle: 'Rings — hover for flyout, click to expand inline',
    flyoutScaffolds: 'Scaffolds',
    flyoutScaffoldsHeader: 'MedChem Scaffolds',
    flyoutScaffoldsTitle: 'Scaffolds — hover for flyout, click to expand inline',
    dragAndReleaseHint: 'Click to select',
    expandAllGroups: 'Expand All',
    expandAllGroupsTitle: 'Expand all functional group abbreviations into explicit atoms',

    bondSingle: 'Single (1)',
    bondDouble: 'Double (2)',
    bondTriple: 'Triple (3)',
    bondChain: 'Chain (K)',
    bondWedge: 'Wedge (W)',
    bondDash: 'Dash (D)',
    symPlus: 'Charge (+)',
    symMinus: 'Charge (−)',
    symCirclePlus: 'Circled (⊕)',
    symCircleMinus: 'Circled (⊖)',
    symRadical: 'Radical (•)',
    symChiral: 'Chiral (*)',

    statusShortcutRight: 'Right-click: Eraser↔Prev Tool · Shift+Drag: Toggle select · Ctrl+C/V',
    rotateHandleTooltip: 'Drag to rotate selection (Shift: 15° snap)',
    curveHandleTooltip: 'Drag to adjust arrow curvature',
    resizeHandleTooltip: 'Drag to resize selection (Shift: lock aspect ratio)',
    emptyHintTitle: 'Click or drag on the canvas to draw a structure',
    emptyHintSub: 'Click-drag bonds/rings to rotate · Right-click: Eraser↔Prev Tool · Drag-erase supported',
    inlineTextHint: 'Enter: new line · Esc / click outside: done',
    fmtSizeDown: 'Decrease font size',
    fmtSizeUp: 'Increase font size',
    fmtBold: 'Bold (Ctrl+B)',
    fmtItalic: 'Italic (Ctrl+I)',
    fmtSup: 'Superscript (Xʸ)',
    fmtSub: 'Subscript (Xᵧ)',
    fmtFormula: 'Chemical formula mode (digits→subscript, +/-/• signs→superscript)',
    rsShowBtn: 'R/S',
    rsShowingBtn: 'R/S',
    ezShowBtn: 'E/Z',
    ezToggleTitle: 'Toggle (E)/(Z) isomer labels for this molecule',
    stereoCenterLabel: 'Stereo',
    editorAtomFormulaTitle: 'Enter Chemical Formula / Group',
    editorArrowTitle: 'Edit Reaction Conditions (Above / Below)',
    editorTextTitle: 'Add Text Note',
    editorEditTextTitle: 'Edit Text Note',
    editorAtomPlaceholder: 'e.g. OMe, NH2, COOH, Cl, Et, Ph',
    editorArrowAbovePlaceholder: 'Above arrow (e.g. Pd/C, H₂)',
    editorArrowBelowPlaceholder: 'Below arrow (e.g. EtOH, rt, 2h)',
    editorTextPlaceholder: 'Enter text',
    editorFormulaError: 'Unrecognized formula (e.g. OMe, NH2, COOH, Cl, Et, Ph)',
    editorAddAsNote: 'Add as Note',
    cancel: 'Cancel',
    apply: 'Apply',
    deleteText: 'Delete',

    toolHints: {
      pick: 'Select Item: click items to select/move · drag empty space to pan canvas · double-click empty space for text',
      select: 'Box Select: drag to select region · double-click empty space for text · Shift+drag to add/toggle',
      lasso: 'Freehand Lasso: draw region to select · double-click empty space for text · Shift+drag to add/toggle',
      erase: 'Eraser: click or drag continuously across atoms, bonds, or labels to erase (Right-click: Previous tool)',
      'bond-single': 'Single Bond: click to sprout at 120° (180° on alkynes), right-click for Eraser',
      'bond-double': 'Double Bond: creates continuous or symmetric carbonyl double bonds',
      'bond-triple': 'Triple Bond: extends linearly at 180° from single bonds, straightens terminal alkynes',
      'bond-wedge': 'Wedge Stereo Bond: front stereobond (click again to flip, auto-computes R/S)',
      'bond-dash': 'Dash Stereo Bond: back stereobond (click again to flip, auto-computes R/S)',
      chain: 'Carbon Chain: drag to draw a zig-zag alkyl chain of any length',
      atom: 'Atom Tool: click or hover+key to replace (press C again on skeletal C to toggle explicit C/CH₃)',
      group: 'Functional Group: click an atom to substitute (auto-adjusts H counts like NH₂→NH)',
      ring: 'Ring / Scaffold: click & drag to rotate around junction (Shift: free angle)',
      'charge-plus': 'Positive Charge (+): click atom to increment formal charge by +1',
      'charge-minus': 'Negative Charge (−): click atom to decrement formal charge by −1',
      'charge-circle-plus': 'Circled Charge (⊕): click atom to add/increment circled positive charge',
      'charge-circle-minus': 'Circled Charge (⊖): click atom to add/decrement circled negative charge',
      radical: 'Radical (•): click atom to toggle unpaired radical electron (auto-adjusts implicit H)',
      'chiral-mark': 'Chiral Center Mark (*): click any atom to manually toggle an asterisk (*)',
      arrow: 'Reaction Arrow (→): drag to place · drag curved midpoint handle to bend · double-click to edit conditions',
      plus: 'Reaction Plus (+): click to place a + symbol between reactants/products',
      text: 'Text / Formula: click existing text to edit · click atom to enter formula (e.g. OMe) · click empty space for note',
    },

    propsTitle: 'Properties',
    propsMultiTitle: (n) => `Properties (${n} Molecules)`,
    propsShowDetails: 'Show details',
    propsHideDetails: 'Hide details',
    molCardTitle: (idx) => `Molecule #${idx}`,
    molCardSelectTitle: 'Click to select this molecule on canvas',
    ro5Pass: 'Ro5: Pass',
    ro5Violations: (n) => `Ro5: ${n} Fail`,
    ro5TooltipViolations: (n) => `Lipinski Ro5 Violations (${n})`,
    ro5TooltipAllPass: 'Passes all Lipinski Rule of 5 criteria',
    ro5Exceeds: (limit) => `(limit ${limit})`,
    ro5ClickHint: 'Click to expand Pass/Fail breakdown',
    ro5DetailTitle: 'Lipinski Rule of 5 Breakdown',
    ro5LabelMw: 'Molecular Weight (MW)',
    ro5LabelClogp: 'Lipophilicity (cLogP)',
    ro5LabelHbd: 'H-Bond Donors (HBD)',
    ro5LabelHba: 'H-Bond Acceptors (HBA)',
    mwLabel: 'Mol. Weight (MW)',
    exactMassLabel: 'Exact Mass',
    chiralCenterCount: (n) => `${n} Chiral Center${n === 1 ? '' : 's'}`,
    chiralCountBadge: (n) => `${n}`,
    chiralShowBtn: '*',
    chiralShowingBtn: '*',
    chiralToggleTooltip: 'Toggle asterisk (*) beside chiral centers in this molecule',
    statHeavy: 'Heavy',
    statBonds: 'Bonds',
    statRings: 'Rings',
    copyShort: 'Copy',
    copiedShort: 'Copied',
    iupacLookupBtn: 'IUPAC / CAS',
    iupacManualHint: 'Queries external API (PubChem/CACTUS) only when clicked.',
    iupacSearchCas: 'Find CAS',
    iupacSearching: 'Searching...',
    iupacGenerating: 'Looking up IUPAC name...',
    iupacLocalTag: 'Local est.',
    iupacCannotGenerate: 'Unable to look up IUPAC name.',
    iupacEmptyPlaceholder: 'Click the button below to look up the IUPAC name manually.',
    casNoMatch: 'No matching CAS Registry Number found.',
    casResultLabel: 'CAS Number (PubChem)',
    casCopyTitle: 'Copy CAS Number',
    casPubchemTitle: 'Open on PubChem',
    privacyNoticeTitle: 'Local Only · Structures Never Sent to Server',
    privacyNoticeDesc:
      'All drawing and property calculations run locally in your browser. Structures are never sent to any server automatically.',
    privacyNoticeExternalNote:
      'External APIs (PubChem / CACTUS) are only called when you manually click IUPAC / CAS or PubChem Import.',
    valenceWarningTitle: (n) => `Valence Warning${n === 1 ? '' : 's'} (${n})`,
    stereoChipTitle: 'IUPAC CIP Chiral Centers / E·Z Double Bonds',

    feedbackBtn: 'Feedback',
    feedbackTitle: 'Report a bug or suggest a feature',
    feedbackModalTitle: 'Feedback / Bug Report',
    feedbackModalSubtitle:
      'Share bugs, usability issues, or feature ideas to help improve the editor.',
    feedbackCatBug: 'Bug Report',
    feedbackCatFeature: 'Feature Idea',
    feedbackCatUx: 'UX / Usability',
    feedbackSummaryLabel: 'Summary',
    feedbackSummaryPlaceholder: 'e.g. Ring geometry distorts after cleaning double bond',
    feedbackDescLabel: 'Details (Steps to reproduce / Expected behavior)',
    feedbackDescPlaceholder:
      'Describe what happened, what you expected, or what feature would help your workflow...',
    feedbackIncludeSmiles: 'Attach current canvas structure (SMILES)',
    feedbackIncludeSmilesWarn: 'Keep unchecked if working with confidential / unpublished compounds.',
    feedbackEnvLabel: 'Auto-attached environment info (no structure included)',
    feedbackSubmitGithub: 'Open GitHub Issue',
    feedbackCopyReport: 'Copy Report',
    feedbackCopied: 'Report Copied!',
    feedbackOpenSourceNote: 'MIT License · OpenChemLib (BSD-3-Clause) · React / Lucide',

    importModalTitle: 'Import Structure',
    importPreviewTitle: 'Structure Preview',
    importConfirmPrompt: 'Add this structure to the canvas?',
    yesBtn: 'Yes',
    noBtn: 'No',
    importTabPubchem: 'Name / CAS',
    importTabSmiles: 'SMILES',
    importTabMol: 'MOL / SDF',
    importTabFile: 'Upload File',
    importPubchemLabel: 'Compound Name or CAS Number (Live PubChem Lookup)',
    importPubchemPlaceholder: 'e.g. Oseltamivir, Indinavir, Penicillin G, 50-78-2',
    importPopular: 'Popular:',
    importSearching: 'Searching PubChem...',
    importSearchAndLoad: 'Search & Load',
    importSmilesLabel: 'SMILES String (Auto 2D layout with stereochemistry)',
    importSmilesPlaceholder: 'e.g. CC(=O)Oc1ccccc1C(=O)O',
    importQuickTest: 'Quick test:',
    importLoadBtn: 'Load',
    importMolLabel: 'MDL MOLfile (V2000/V3000) or SDF Text',
    importMolPlaceholder: 'Paste MOLfile or SDF block here...',
    importFileTitle: 'Select file (.png, .svg, .mol, .sdf, .smi, .json)',
    importFileDesc: 'Import ChemSketch Smart Images (.png/.svg) or structures from ChemDraw, RDKit, and DockStudio.',
    exportModalTitle: 'Export Structure',
    exportCopyText: 'Copy Text',
    exportCopiedClipboard: 'Copied!',
    exportDownloadExt: (ext) => `Download .${ext}`,
    exportSendHost: 'Send to DockStudio',
    exportImageTitle: 'Export Smart Image (embeds re-editable structure data)',
    exportTransparentBg: 'Transparent background',
    exportSvgBtn: 'SVG Vector',
    exportPngBtn: 'High-Res PNG (3x)',

    toastLoaded: (name) => `Loaded ${name}`,
    toastAdded: (name) => `Added structure (${name})`,
    toastLoadedMol: 'Imported MOL/SDF structure',
    toastLoadedJson: 'Imported ChemSketch JSON',
    toastSentHost: 'Sent structure to DockStudio / Host App.',
    toastShareCopied: 'Shareable link copied to clipboard!',
    toastShareFailed: 'Failed to copy link.',
    toastPngCopied: 'Copied Smart PNG (Ctrl+V in PowerPoint & re-editable in ChemSketch · Ctrl+Shift+C for ChemDraw MOL)',
    toastPngFailed: 'Image copy failed. Check browser clipboard permissions.',
    toastPngUnsupported: 'PNG clipboard copy is not supported in this browser.',
    toastMolCopied: (count) => `Copied ${count} atoms as MOL (ChemDraw paste · Ctrl+C for PPT Smart Image)`,
    toastSmilesCopied: 'Copied Isomeric SMILES.',
    toastPastedInternal: 'Pasted structure.',
    toastPastedSmartImage: (atoms) =>
      atoms > 0
        ? `Restored editable structure from Smart Image (${atoms} atoms)`
        : 'Restored editable annotations from Smart Image.',
    toastPastedSmartSvg: 'Restored editable structure from Smart SVG.',
    toastPastedCdxml: 'Pasted ChemDraw (CDXML) structure.',
    toastPastedMol: 'Pasted external structure (MOL).',
    toastPastedSmiles: 'Pasted external structure (SMILES).',
    toastPastedCdxHint:
      'Browser cannot read binary ChemDraw CDX directly. Use [Copy As → SMILES / MOL Text] in ChemDraw.',
    toastImageNoMetadataHint:
      'No embedded ChemSketch data found in this image. If resized in PowerPoint, right-click [Save as Picture] and drag-drop the PNG onto the canvas.',
    dropOverlayTitle: 'Drop structure file here',
    dropOverlaySub: 'Supports Smart PNG / SVG · MOL · SDF · JSON',
    toastCleaned: 'Cleaned 2D layout.',
    toastCleanFailed: 'Clean 2D failed. Please check the structure.',
    toastExpandedGroups: 'Expanded all functional group abbreviations.',
    toastColorApplied: 'Updated color of selection.',
    toastColorReset: 'Reset selection to default colors.',
  },
};
