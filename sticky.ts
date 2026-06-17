import { AnyObj, utils } from '@weapp/ui';
import { formClsPrefix } from '../constants';
import { getTransformParent, hasTransformAttr } from './tools';
import { isDOM } from '../components/public/Form/utils';
import { getHash } from './index';

type StickyOptionType = {
    /** 触发吸顶的容器 */
    stickyTrigger: string;
    /** 需要吸顶的元素 */
    stickyElements: StickyElementType[];
    /** 底部边界 */
    bottomBoundary?: number | { target: string; offset?: number };
    /** 吸顶触发元素，插件内部计算，不需要额外传递 */
    stickyTriggerElement?: HTMLElement;
}

type StickyElementType = {
    /** 吸顶元素选择器 */
    selector: string;
    /** 是否需要占位 */
    noPlaceholder?: boolean;
    /** 是否要设置overflow */
    noOverflow?: boolean;
    /** 吸顶元素，插件内部计算，不需要额外传递 */
    stickyElement?: HTMLElement;
    /** 横向滚动容器 */
    horizonScrollContainer?: string;
}

class StickyPlugin {
    // 滚动容器
    scrollContainer: HTMLElement | null = null;
    // 需要吸顶的项
    stickyOptions: StickyOptionType[] = [];
    // 是否有transform父级
    transformParent: HTMLElement | null | undefined = undefined;
    // 是否已吸顶
    isSticky: boolean[] = [];
    // 是否已占位
    isPlaceholderSet: boolean = false;
    // 是否强制刷新
    forceRefresh: boolean = false;
    // 滚动容器resize监听
    resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
        this.forceRefresh = true;
        this.transformParent = undefined;
        this.handleScroll();
    }) : null;
    // 吸顶触发元素原始偏移量
    initOffset: number = -1;
    // 标识
    stickyKey: string = getHash();
    // 记录各实例偏移高度
    static offsetHeightMap = new Map();

    constructor(options: AnyObj) {
        const { scrollContainer, stickyOptions } = options;
        this.scrollContainer = isDOM(scrollContainer) ? scrollContainer : document.querySelector(scrollContainer as string);
        this.stickyOptions = this.initStickyOptions(stickyOptions);
        if (this.scrollContainer) {
            window.addEventListener('scroll', this.handleScroll, true);
            window.addEventListener('orientationchange', this.refreshSticky, true);
            this.resizeObserver?.observe(this.scrollContainer);
        }
    }

    /**
     * 初始化吸顶选项
     * @param stickyOptions
     */
    initStickyOptions = (stickyOptions: StickyOptionType[]) => {
        return stickyOptions.map((item: StickyOptionType) => {
            const { stickyTrigger, stickyElements } = item || {};
            const stickyTriggerElement = this.getElement(stickyTrigger, this.scrollContainer as Element);
            const { rectTop } = this.getElementInfo(stickyTriggerElement);
            this.initOffset = rectTop;
            return {
                ...item,
                stickyElements: stickyElements.map((_item: StickyElementType) => {
                    const { selector } = _item;
                    const stickyElement = this.getElement(selector, stickyTriggerElement);
                    return {
                        ..._item,
                        stickyElement
                    };
                }),
                stickyTriggerElement
            };
        });
    };

    /**
     * 根据选择器获取元素
     * @param element
     * @param parent
     */
    getElement = (element: string, parent?: Element) => {
        return (parent || document).querySelector(element) as HTMLElement;
    };

    /**
     * 获取组件元素信息，如height、width、top、bottom
     * @param element
     */
    getElementInfo = (element: Element) => {
        const rect = element?.getBoundingClientRect();
        return {
            rectWidth: rect?.width || 0,
            rectHeight: rect?.height || 0,
            rectTop: rect?.top || 0,
            rectLeft: rect?.left || 0,
            rectBottom: rect?.bottom || 0
        };
    };

    /**
     * 获取底部边界
     * @param item
     */
    getBottomBoundary = (item: StickyOptionType) => {
        const { bottomBoundary } = item || {};
        if (!bottomBoundary) {
            return null;
        }
        if (typeof bottomBoundary === 'number') {
            return bottomBoundary;
        }
        const { target, offset = 0 } = bottomBoundary;
        const targetElement = this.getElement(target, this.scrollContainer as Element);
        return this.getElementInfo(targetElement).rectBottom - offset;
    };

    /**
     * 插入吸顶占位
     * @param element
     */
    insertStickyPlaceholder = (element: Element) => {
        const placeholder = document.createElement('div');
        const { rectWidth, rectHeight } = this.getElementInfo(element);
        placeholder.style.height = `${rectHeight}px`;
        placeholder.style.width = `${rectWidth}px`;
        placeholder.classList.add(`${formClsPrefix}__sticky-placeholder`);
        element.parentNode && element.parentNode.insertBefore(placeholder, element.nextSibling);
    };

    /**
     * 获取初始吸顶top
     * @param scrollEleTop
     */
    getInitFixedTop = (scrollEleTop: number) => {
        if (this.transformParent === undefined) {
            this.transformParent = getTransformParent(this.scrollContainer as Element);
        }
        const { rectTop: transformRectTop } = this.getElementInfo(this.transformParent!);
        return this.transformParent && hasTransformAttr(this.transformParent) ? scrollEleTop - transformRectTop : scrollEleTop;
    };

    /**
     * 获取初始吸顶left
     * @param elementLeft
     */
    getElementFixedLeft = (elementLeft: number) => {
        if (this.transformParent === undefined) {
            this.transformParent = getTransformParent(this.scrollContainer as Element);
        }
        const { rectLeft: transformRectLeft } = this.getElementInfo(this.transformParent!);
        return this.transformParent && hasTransformAttr(this.transformParent) ? elementLeft - transformRectLeft : elementLeft;
    };

    /**
     * 刷新吸顶效果
     */
    refreshSticky = () => {
        this.forceRefresh = true;
        this.handleScroll();
    };

    /**
     * 滚动事件
     */
    handleScroll = utils.debounce(() => {
        if (!this.isPlaceholderSet) {
            // 插入吸顶占位
            this.stickyOptions.forEach((item: StickyOptionType, index: number) => {
                this.isSticky[index] = false;
                const { stickyTrigger, stickyElements } = item || {};
                const stickyTriggerElement = item.stickyTriggerElement || this.getElement(stickyTrigger, this.scrollContainer as Element);
                stickyElements.forEach((item: StickyElementType) => {
                    const { selector, noPlaceholder } = item;
                    const element = item.stickyElement || this.getElement(selector, stickyTriggerElement);
                    element && !noPlaceholder && this.insertStickyPlaceholder(element);
                });
            });
            this.isPlaceholderSet = true;
        }
        const {
            rectTop: scrollEleTop,
            rectBottom: scrollEleBottom,
            rectHeight: scrollEleHeight
        } = this.getElementInfo(this.scrollContainer!);
        const initFixedTop = this.getInitFixedTop(scrollEleTop);
        let fixedTop = initFixedTop + this.calcOffsetHeight();
        let offsetTop = scrollEleTop + this.calcOffsetHeight();
        let offsetHeight = 0;
        this.stickyOptions.forEach((item, index: number) => {
            const _isSticky = this.isSticky[index];
            const { stickyTrigger, stickyElements } = item || {};
            const stickyTriggerElement = item.stickyTriggerElement || this.getElement(stickyTrigger, this.scrollContainer as Element);
            const {
                rectTop: stickyTriggerTop,
                rectWidth: stickyTriggerWidth,
                rectBottom: stickyTriggerBottom
            } = this.getElementInfo(stickyTriggerElement);
            const bottomBoundary = this.getBottomBoundary(item) ?? stickyTriggerBottom;
            // 未吸顶且超出可视范围，不执行任何重绘操作
            if (!_isSticky && (stickyTriggerTop > scrollEleBottom || bottomBoundary < offsetTop)) {
                return;
            }
            // 该触发元素所有需要吸顶元素高度总和，作为判断什么时候需要吸顶的条件，以及偏移量的计算
            const stickyHeight = stickyElements.reduce((result: number, item: StickyElementType) => {
                const { selector } = item;
                const element = item.stickyElement || this.getElement(selector, stickyTriggerElement);
                if (element) {
                    const { rectHeight: elementHeight } = this.getElementInfo(element);
                    const style = window.getComputedStyle(element);
                    const marginTop = (style?.marginTop || '0px').replace('px', '');
                    const marginBottom = (style?.marginBottom || '0px').replace('px', '');
                    result += elementHeight + Number(marginTop) + Number(marginBottom);
                }
                return result;
            }, 0);
            // 触发元素顶部超过滚动容器顶部偏移位置
            const topExceededOffset = stickyTriggerTop <= offsetTop;
            // 触发元素底部超出滚动容器顶部偏移位置，即触发元素超出可视区域
            const bottomExceededOffset = bottomBoundary - stickyHeight <= offsetTop;
            // 吸顶元素总高度小于滚动容器高度
            const stickyHeightValid = stickyHeight < scrollEleHeight;
            if (topExceededOffset && !bottomExceededOffset && stickyHeightValid) {
                // 满足吸顶位置条件，且之前未吸顶，添加吸顶样式
                if (!_isSticky || this.forceRefresh) {
                    this.isSticky[index] = true;
                    this.forceRefresh = false;
                    stickyElements.forEach((item: StickyElementType) => {
                        const { selector, noPlaceholder, noOverflow, horizonScrollContainer } = item;
                        const element = item.stickyElement || this.getElement(selector, stickyTriggerElement);
                        if (element) {
                            const { rectHeight: elementHeight, rectLeft: elementLeft } = this.getElementInfo(element);
                            const style = window.getComputedStyle(element);
                            const fixedLeft = this.getElementFixedLeft(elementLeft);
                            const marginTop = (style?.marginTop || '0px').replace('px', '');
                            const marginLeft = (style?.marginLeft || '0px').replace('px', '');
                            const marginRight = (style?.marginRight || '0px').replace('px', '');
                            const marginBottom = (style?.marginBottom || '0px').replace('px', '');
                            const stickyPlaceholder = element.nextSibling as HTMLElement;
                            element.style.position = 'fixed';
                            element.style.top = `${fixedTop}px`;
                            element.style.left = `${fixedLeft}px`;
                            element.style.width = `${stickyTriggerWidth - Number(marginLeft) - Number(marginRight)}px`;
                            element.style.backgroundColor = (style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)') ? style.backgroundColor : '#fff';
                            element.style.opacity = '1';
                            element.style.zIndex = `100`;
                            if (noOverflow) {
                                element.style.overflow = 'hidden';
                            }
                            if (!noPlaceholder) {
                                stickyPlaceholder.style.display = 'block';
                            }
                            fixedTop += elementHeight + Number(marginTop) + Number(marginBottom);
                            offsetTop += elementHeight + Number(marginTop) + Number(marginBottom);
                            offsetHeight += elementHeight + Number(marginTop) + Number(marginBottom);
                            // 横向滚动scrollLeft处理
                            if (horizonScrollContainer) {
                                const horizonScrollElement = horizonScrollContainer === 'parent' ? element.parentElement : this.getElement(horizonScrollContainer, stickyTriggerElement);
                                if (element.scrollLeft !== horizonScrollElement?.scrollLeft) {
                                    element.scrollTo({
                                        left: horizonScrollElement?.scrollLeft
                                    });
                                }
                            }
                        }
                    });
                } else {
                    fixedTop += stickyHeight;
                    offsetTop += stickyHeight;
                    offsetHeight += stickyHeight;
                }
            } else {
                // 不满足吸顶位置条件，且之前已吸顶，去除吸顶样式
                if (_isSticky || this.forceRefresh) {
                    this.isSticky[index] = false;
                    this.forceRefresh = false;
                    stickyElements.forEach((item: StickyElementType) => {
                        const { selector, noPlaceholder, noOverflow } = item;
                        const element = item.stickyElement || this.getElement(selector, stickyTriggerElement);
                        if (element) {
                            const { rectHeight: elementHeight } = this.getElementInfo(element);
                            const style = window.getComputedStyle(element);
                            const marginTop = (style?.marginTop || '0px').replace('px', '');
                            const marginBottom = (style?.marginBottom || '0px').replace('px', '');
                            const stickyPlaceholder = element.nextSibling as HTMLElement;
                            element.style.position = '';
                            element.style.top = '';
                            element.style.left = '';
                            element.style.width = '';
                            element.style.backgroundColor = '';
                            element.style.opacity = '';
                            element.style.zIndex = ``;
                            if (!noPlaceholder) {
                                stickyPlaceholder.style.display = 'none';
                            }
                            if (noOverflow) {
                                element.style.overflow = '';
                            }
                            fixedTop -= elementHeight - Number(marginTop) - Number(marginBottom);
                            offsetTop -= elementHeight - Number(marginTop) - Number(marginBottom);
                            offsetHeight -= elementHeight - Number(marginTop) - Number(marginBottom);
                        }
                    });
                } else {
                    fixedTop -= stickyHeight;
                    offsetTop -= stickyHeight;
                    offsetHeight -= stickyHeight;
                }
            }
        });
        StickyPlugin.offsetHeightMap.set(this.stickyKey, {
            initOffset: this.initOffset,
            offsetHeight,
            scrollContainer: this.scrollContainer
        });
    }, 200);

    /**
     * 计算偏移量
     */
    calcOffsetHeight = () => {
        let _offset = 0;
        StickyPlugin.offsetHeightMap.forEach((value: AnyObj) => {
            if (value && value.initOffset < this.initOffset && value.scrollContainer === this.scrollContainer) {
                _offset += value.offsetHeight;
            }
        });
        return _offset;
    };

    /**
     * 销毁
     */
    destroy = () => {
        window.removeEventListener('scroll', this.handleScroll, true);
        window.removeEventListener('orientationchange', this.refreshSticky, true);
        StickyPlugin.offsetHeightMap.delete(this.stickyKey);
        this.resizeObserver?.disconnect();
    };
}

export default StickyPlugin;
