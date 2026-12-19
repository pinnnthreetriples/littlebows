<<<<<<<< HEAD:src/shop_bot/webapp/next/assets/getTexelRangeRects-CAqCoyGV.js
import{Hr as e,In as t,Xr as n}from"./main-Boo25yz7.js";var r={name:`texture-bit`,vertex:{header:`
========
import{Hr as e,In as t,Xr as n}from"./main-CVTfZjf1.js";var r={name:`texture-bit`,vertex:{header:`
>>>>>>>> 69c48896 («🎞 Пробники» ведут в игру: окно «ВЫИГРАЙ ВИДЕО» с кнопкой «КРУТИТЬ»):src/shop_bot/webapp/next/assets/getTexelRangeRects-BZjBpR5x.js

        struct TextureUniforms {
            uTextureMatrix:mat3x3<f32>,
        }

        @group(2) @binding(2) var<uniform> textureUniforms : TextureUniforms;
        `,main:`
            uv = (textureUniforms.uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
            @group(2) @binding(0) var uTexture: texture_2d<f32>;
            @group(2) @binding(1) var uSampler: sampler;


        `,main:`
            outColor = textureSample(uTexture, uSampler, vUV);
        `}},i={name:`texture-bit`,vertex:{header:`
            uniform mat3 uTextureMatrix;
        `,main:`
            uv = (uTextureMatrix * vec3(uv, 1.0)).xy;
        `},fragment:{header:`
        uniform sampler2D uTexture;


        `,main:`
            outColor = texture(uTexture, vUV);
        `}};function a(e,t){for(let r in e.attributes){let i=e.attributes[r],a=t[r];a?(i.format!=null||(i.format=a.format),i.offset!=null||(i.offset=a.offset),i.instance!=null||(i.instance=a.instance)):i.format||n(`Attribute ${r} is not present in the shader, but is present in the geometry. Unable to infer attribute details.`)}o(e)}function o(t){let{buffers:n,attributes:r}=t,i={},a={};for(let e in n){let t=n[e];i[t.uid]=0,a[t.uid]=0}for(let t in r){let n=r[t];i[n.buffer.uid]+=e(n.format).stride}for(let t in r){let n=r[t];n.stride!=null||(n.stride=i[n.buffer.uid]),n.start!=null||(n.start=a[n.buffer.uid]),a[n.buffer.uid]+=e(n.format).stride}}var s=[];s[t.NONE]=void 0,s[t.DISABLED]={stencilWriteMask:0,stencilReadMask:0},s[t.RENDERING_MASK_ADD]={stencilFront:{compare:`equal`,passOp:`increment-clamp`},stencilBack:{compare:`equal`,passOp:`increment-clamp`}},s[t.RENDERING_MASK_REMOVE]={stencilFront:{compare:`equal`,passOp:`decrement-clamp`},stencilBack:{compare:`equal`,passOp:`decrement-clamp`}},s[t.MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`equal`,passOp:`keep`},stencilBack:{compare:`equal`,passOp:`keep`}},s[t.INVERSE_MASK_ACTIVE]={stencilWriteMask:0,stencilFront:{compare:`not-equal`,passOp:`keep`},stencilBack:{compare:`not-equal`,passOp:`keep`}};function c(e,t,n,r,i){if(e=Math.max(0,e),t=Math.min(t,n*r),e>=t)return 0;let a=Math.floor(e/n),o=e-a*n,s=Math.floor(t/n),c=t-s*n;if(a===s)return i[0].set(o,a,c-o,1),1;let l=0,u=a;return o>0&&(i[l++].set(o,a,n-o,1),u++),s>u&&i[l++].set(0,u,n,s-u),c>0&&i[l++].set(0,s,c,1),l}export{i as a,r as i,s as n,a as r,c as t};