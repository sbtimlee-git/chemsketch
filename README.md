# ChemSketch — Standalone 2D Chemical Structure Editor

- **Live Web App**: https://sbtimlee-git.github.io/chemsketch/
- **Repository**: https://github.com/sbtimlee-git/chemsketch

ChemDraw 스타일의 독립 실행형 웹 화학 구조 드로잉 프로그램입니다. 추후 **DockStudio(Streamlit)** 또는 다른 웹 앱 내부에 리간드 스케처로 바로 임베드할 수 있도록 모듈형 구조와 양방향 브릿지(`Streamlit Custom Component v1` + `postMessage`)를 기본 내장하고 있습니다.

## 주요 기능

- **스마트 탄소 결합선 그리기**:
  - 단일(`1`), 이중(`2`), 삼중(`3`), Wedge(`W`), Dash(`D`) 입체 결합 및 지그재그 탄소 사슬(`K`)
  - 기존 원자 클릭 시 **120° 자동 지그재그 연장**, 드래그 시 **15° 각도 스냅** 및 기존 원자 자동 자석 스냅(고리 닫기)
  - 고리 내부 이중결합 자동 안쪽 정렬
- **원자 및 작용기(Superatom) 표시**:
  - `C, N, O, S, P, F, Cl, Br, I, B, Si, H` 팔레트 + **원자 호버 후 키보드 단축키**로 즉시 치환(`O, N, S, F, P, C, B, I, H, L(Cl), R(Br)`)
  - 형식 전하(`+` / `−`) 및 암묵적 수소 자동 계산 (좌/우 결합 방향에 따라 `OH` / `HO` 자동 정렬)
  - `-OH`, `-NH₂`, `-COOH`, `-CHO`, `-CN`, `-NO₂`, `-OMe`, `-OEt`, `-CF₃`, `-CONH₂`, `-Ac`, `-NHAc`, `-SO₃H`, `-Ph`, `-Boc`, `-t-Bu`, `-PO₃H₂`, `-Me` 작용기 지원 (분자량·SMILES·MOL 내보내기 시 자동 화학 확장, 더블클릭으로 캔버스 위에서 바로 펼치기 가능)
- **고리(Cyclic) 템플릿 1-클릭 배치 & 축합**:
  - 3~8원 고리, Benzene, Pyridine, Naphthalene 제공
  - 빈 공간 클릭(배치), **기존 결합선 위 클릭(축합 고리 자동 접합)**, 기존 원자 위 클릭(꼭짓점 결합) 실시간 고스트 프리뷰
- **실시간 분자량 & MedChem 물성 계산**:
  - 분자식(Hill 표기법), 분자량(IUPAC MW), 정확 질량(Exact Mass), 원자가 초과 경고
  - `cLogP`, `TPSA`, `HBD/HBA`, Lipinski Rule of 5 체크 및 Canonical SMILES 실시간 생성
- **불러오기 / 내보내기**:
  - Import: SMILES(2D 자동 좌표 배치), MDL MOLfile(V2000/V3000), SDF, ChemSketch JSON
  - Export: SMILES(`.smi`), MOLfile V2000(`.mol`), SDF(`.sdf`), SVG 벡터, PNG 고해상도(3x), JSON
  - OpenChemLib 기반 **2D 자동 좌표 정리(Clean 2D)**

## 실행 및 빌드

```bash
npm install
npm run dev      # 로컬 개발 서버 실행 (http://localhost:5173)
npm test         # 화학 엔진/MOLfile/고리 축합 단위 테스트 실행
npm run build    # 프로덕션 정적 빌드 (dist/ 생성)
```

## DockStudio (Streamlit) 연동 방법

`ChemSketch`는 빌드 결과물(`dist/`)을 Streamlit Custom Component로 바로 붙일 수 있도록 `src/bridge/embedBridge.ts`에 `streamlit:componentReady` / `streamlit:render` / `streamlit:setComponentValue` 프로토콜을 내장하고 있습니다.

1. `npm run build`로 `dist/` 폴더를 생성한 뒤 `dockstudio/src/dockstudio/sketcher_dist/`로 복사합니다.
2. DockStudio의 `app.py`에서 아래와 같이 컴포넌트를 선언하면, 사용자가 구조를 그린 뒤 **"DockStudio 적용"** 버튼을 누르는 즉시 `{ smiles, molfile, sdf, formula, molecularWeight }`가 Python으로 전달되어 `prepare_ligand_from_smiles` 또는 `prepare_ligand_from_sdf`에 바로 연결됩니다.

```python
import streamlit.components.v1 as components

_chemsketch = components.declare_component("chemsketch", path="src/dockstudio/sketcher_dist")

result = _chemsketch(smiles=default_smiles, height=640, key="ligand_sketcher")
if result and result.get("smiles"):
    lig = prepare_ligand_from_smiles(smiles=result["smiles"], name=result.get("name", "sketched_ligand"))
```

또는 별도 React 앱에서는 `<ChemSketchEditor initialSmiles="..." onExport={(payload) => ...} />` 컴포넌트를 직접 import할 수 있습니다.
