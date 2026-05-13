figma.showUI(__html__, { width: 400, height: 600 });

interface FontStyleValue {
    fontSize: number;
    fontFamily: string;
    fontWeight: number;
    lineHeight: number;
    letterSpacing: number;
    textDecoration: string;
    textCase: string;
    paragraphSpacing: number;
}

interface GeneratedStyle {
    name: string;
    value: FontStyleValue;
}

interface FontInfo {
    family: string;
    style: string;
}

interface GenerateMessage {
    type: 'generate';
    language: 'Kor' | 'Eng' | 'Jpn';
    fontFamily: string;
    styleName: string;
    fontSizeMin: number;
    fontSizeMax: number;
    fontSizeStep: number;
}

interface GetFontsMessage {
    type: 'get-fonts';
}

interface GetWeightsMessage {
    type: 'get-weights';
    fontFamily: string;
}

interface RegisterStylesMessage {
    type: 'register-styles';
    data: { font: Record<string, unknown> };
    collectionName: string;
}

type PluginMessage = GenerateMessage | GetFontsMessage | GetWeightsMessage | RegisterStylesMessage;

function getWeightNumber(style: string): number {
    const styleToWeight: Record<string, number> = {
        'Thin': 100,
        'Hairline': 100,
        'ExtraLight': 200,
        'Extra Light': 200,
        'UltraLight': 200,
        'Ultra Light': 200,
        'Light': 300,
        'Regular': 400,
        'Normal': 400,
        'Medium': 500,
        'SemiBold': 600,
        'Semi Bold': 600,
        'DemiBold': 600,
        'Demi Bold': 600,
        'Bold': 700,
        'ExtraBold': 800,
        'Extra Bold': 800,
        'UltraBold': 800,
        'Ultra Bold': 800,
        'Black': 900,
        'Heavy': 900,
    };
    return styleToWeight[style] || 400;
}

function getFontStyleFromWeight(weight: number): string {
    const weightMap: Record<number, string> = {
        100: 'Thin',
        200: 'ExtraLight',
        300: 'Light',
        400: 'Regular',
        500: 'Medium',
        600: 'SemiBold',
        700: 'Bold',
        800: 'ExtraBold',
        900: 'Black'
    };
    return weightMap[weight] || 'Regular';
}

interface ParsedStyle {
    name: string;
    value: FontStyleValue;
}

function parseFontStyles(fontObj: Record<string, unknown>, prefix = ''): ParsedStyle[] {
    const results: ParsedStyle[] = [];

    for (const [key, val] of Object.entries(fontObj)) {
        const currentPath = prefix ? `${prefix}/${key}` : key;
        const value = val as Record<string, unknown>;

        if (value.type === 'custom-fontStyle' && value.value) {
            results.push({
                name: currentPath,
                value: value.value as FontStyleValue
            });
        } else if (typeof value === 'object' && value !== null) {
            results.push(...parseFontStyles(value as Record<string, unknown>, currentPath));
        }
    }

    return results;
}

async function registerStylesToFigma(
    fontData: Record<string, unknown>,
    collectionName: string
): Promise<{ createdCount: number; updatedCount: number }> {
    const styles = parseFontStyles(fontData);
    let createdCount = 0;
    let updatedCount = 0;

    let collection = (await figma.variables.getLocalVariableCollectionsAsync())
        .find(c => c.name === collectionName);

    if (!collection) {
        collection = figma.variables.createVariableCollection(collectionName);
    }

    if (!collection.modes[0] || !collection.modes[0].modeId) {
        throw new Error("Collection에 모드가 없습니다.");
    }
    const modeId = collection.modes[0].modeId;

    const existingStyles = await figma.getLocalTextStylesAsync();
    const styleMap = new Map(existingStyles.map(s => [s.name, s]));

    const totalStyles = styles.length;
    let currentStyle = 0;

    for (const item of styles) {
        const { name, value } = item;
        currentStyle++;

        figma.ui.postMessage({
            type: 'register-progress',
            current: currentStyle,
            total: totalStyles,
            message: `${name} 등록 중...`
        });

        let textStyle = styleMap.get(name);
        if (textStyle) {
            updatedCount++;
        } else {
            textStyle = figma.createTextStyle();
            textStyle.name = name;
            createdCount++;
        }

        const fontName: FontName = {
            family: value.fontFamily,
            style: getFontStyleFromWeight(value.fontWeight)
        };

        await figma.loadFontAsync(fontName);

        textStyle.fontName = fontName;
        textStyle.fontSize = value.fontSize;
        textStyle.letterSpacing = { value: value.letterSpacing, unit: 'PIXELS' };
        textStyle.lineHeight = { value: value.lineHeight, unit: 'PIXELS' };
        textStyle.paragraphSpacing = value.paragraphSpacing;

        if (value.textDecoration === 'underline') {
            textStyle.textDecoration = 'UNDERLINE';
        } else if (value.textDecoration === 'line-through') {
            textStyle.textDecoration = 'STRIKETHROUGH';
        } else {
            textStyle.textDecoration = 'NONE';
        }

        if (value.textCase === 'uppercase') {
            textStyle.textCase = 'UPPER';
        } else if (value.textCase === 'lowercase') {
            textStyle.textCase = 'LOWER';
        } else if (value.textCase === 'capitalize') {
            textStyle.textCase = 'TITLE';
        } else {
            textStyle.textCase = 'ORIGINAL';
        }

        const varName = "lineHeight/" + name;
        let lineHeightVar = (await figma.variables.getLocalVariablesAsync('FLOAT'))
            .find(v => v.name === varName && v.variableCollectionId === collection!.id);

        if (!lineHeightVar) {
            lineHeightVar = figma.variables.createVariable(varName, collection!.id, 'FLOAT');
        }

        lineHeightVar.setValueForMode(modeId, value.lineHeight);

        try {
            textStyle.setBoundVariable('lineHeight', lineHeightVar);
        } catch (e) {
            console.error(`LineHeight 바인딩 실패: ${name}`, e);
        }
    }

    return { createdCount, updatedCount };
}

function calculate4ptLineHeight(autoHeight: number): number {
    return Math.ceil((autoHeight + 0.01) / 4) * 4;
}

async function getAvailableFonts(): Promise<string[]> {
    const fonts = await figma.listAvailableFontsAsync();
    const families = new Set<string>();
    for (const font of fonts) {
        families.add(font.fontName.family);
    }
    return Array.from(families).sort();
}

async function getFontWeights(fontFamily: string): Promise<FontInfo[]> {
    const fonts = await figma.listAvailableFontsAsync();
    const weights: FontInfo[] = [];
    for (const font of fonts) {
        if (font.fontName.family === fontFamily) {
            weights.push({
                family: font.fontName.family,
                style: font.fontName.style
            });
        }
    }
    return weights;
}

async function measureAutoLineHeight(fontName: FontName, fontSize: number): Promise<number> {
    await figma.loadFontAsync(fontName);

    const textNode = figma.createText();
    textNode.fontName = fontName;
    textNode.fontSize = fontSize;
    textNode.lineHeight = { unit: 'AUTO' };
    textNode.characters = '가나다ABCあいう';

    const autoHeight = textNode.height;
    textNode.remove();

    return autoHeight;
}

async function generateStyles(
    language: string,
    fontFamily: string,
    styleName: string,
    fontSizeMin: number,
    fontSizeMax: number,
    fontSizeStep: number
): Promise<{ styles: GeneratedStyle[]; json: Record<string, unknown> }> {
    const weights = await getFontWeights(fontFamily);
    const styles: GeneratedStyle[] = [];
    const fontStyles: Record<string, Record<string, unknown>> = {};
    const jsonOutput = {
        font: {
            [styleName]: fontStyles
        }
    };

    const totalOperations = weights.length * Math.ceil((fontSizeMax - fontSizeMin) / fontSizeStep + 1);
    let currentOperation = 0;

    for (const weightInfo of weights) {
        const fontName: FontName = { family: fontFamily, style: weightInfo.style };
        const weightName = weightInfo.style;
        const weightNumber = getWeightNumber(weightInfo.style);

        const weightStyles: Record<string, unknown> = {};
        fontStyles[weightName] = weightStyles;

        for (let fontSize = fontSizeMin; fontSize <= fontSizeMax; fontSize += fontSizeStep) {
            currentOperation++;
            figma.ui.postMessage({
                type: 'progress',
                current: currentOperation,
                total: totalOperations,
                message: `${weightName} ${fontSize}px 처리 중...`
            });

            const autoHeight = await measureAutoLineHeight(fontName, fontSize);
            const lineHeight = calculate4ptLineHeight(autoHeight);

            const styleFullName = `${language}/${styleName}/${weightName}/${fontSize}`;
            const styleValue: FontStyleValue = {
                fontSize,
                fontFamily,
                fontWeight: weightNumber,
                lineHeight,
                letterSpacing: 0,
                textDecoration: 'none',
                textCase: 'none',
                paragraphSpacing: 0
            };

            styles.push({ name: styleFullName, value: styleValue });

            weightStyles[`${fontSize}px`] = {
                type: 'custom-fontStyle',
                value: styleValue
            };
        }
    }

    return { styles, json: jsonOutput };
}

figma.ui.onmessage = async (msg: PluginMessage) => {
    if (msg.type === 'get-fonts') {
        try {
            const fonts = await getAvailableFonts();
            figma.ui.postMessage({ type: 'fonts-list', fonts });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            figma.notify('❌ 폰트 목록 가져오기 실패: ' + message, { error: true });
        }
    }

    if (msg.type === 'get-weights') {
        try {
            const weights = await getFontWeights(msg.fontFamily);
            figma.ui.postMessage({ type: 'weights-list', weights });
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            figma.notify('❌ Weight 목록 가져오기 실패: ' + message, { error: true });
        }
    }

    if (msg.type === 'generate') {
        try {
            figma.ui.postMessage({ type: 'generation-start' });

            const { styles, json } = await generateStyles(
                msg.language,
                msg.fontFamily,
                msg.styleName,
                msg.fontSizeMin,
                msg.fontSizeMax,
                msg.fontSizeStep
            );

            figma.ui.postMessage({
                type: 'generation-complete',
                json,
                styleCount: styles.length
            });

            figma.notify(`✅ ${styles.length}개의 스타일 JSON 생성 완료!`);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            figma.notify('❌ 생성 실패: ' + message, { error: true });
            figma.ui.postMessage({ type: 'generation-error', error: message });
        }
    }

    if (msg.type === 'register-styles') {
        try {
            figma.ui.postMessage({ type: 'register-start' });

            const fontData = msg.data.font as Record<string, unknown>;
            if (!fontData) {
                figma.notify("❌ JSON에 'font' 섹션이 없습니다.", { error: true });
                figma.ui.postMessage({ type: 'register-error', error: "JSON에 'font' 섹션이 없습니다." });
                return;
            }

            const { createdCount, updatedCount } = await registerStylesToFigma(fontData, msg.collectionName);

            figma.ui.postMessage({
                type: 'register-complete',
                createdCount,
                updatedCount
            });

            figma.notify(`✅ ${createdCount}개 생성, ${updatedCount}개 업데이트 완료!`);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            figma.notify("❌ 등록 실패: " + message, { error: true });
            figma.ui.postMessage({ type: 'register-error', error: message });
        }
    }
};
